import re
import hashlib
import logging
import secrets
from smtplib import SMTPException
from django.conf import settings
from django.contrib.auth.views import PasswordResetView
from django.core.cache import cache
from django.contrib.auth import authenticate, login as auth_login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import transaction, IntegrityError, OperationalError
from django.db.models import Q
from django.http import HttpResponseRedirect, JsonResponse, HttpResponseNotFound, HttpResponseServerError
from django.shortcuts import redirect, render
from django.urls import reverse_lazy
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from .models import Organization, OrganizationMembership, UserInvitation, UserProfile

logger = logging.getLogger(__name__)


def _password_reset_rate_limited(request):
    ip_address = request.META.get('REMOTE_ADDR', '')
    cache_key = 'password-reset-request:' + hashlib.sha256(ip_address.encode('utf-8')).hexdigest()
    if cache.add(cache_key, 1, timeout=3600):
        return False
    try:
        return cache.incr(cache_key) > 5
    except ValueError:
        return not cache.add(cache_key, 1, timeout=3600)


class RateLimitedPasswordResetView(PasswordResetView):
    template_name = 'registration/password_reset_form.html'
    email_template_name = 'registration/password_reset_email.html'
    subject_template_name = 'registration/password_reset_subject.txt'
    success_url = reverse_lazy('password_reset_done')
    extra_email_context = {'site_name': 'CONVOSIS Books'}
    rate_limited = False

    def dispatch(self, request, *args, **kwargs):
        self.rate_limited = request.method == 'POST' and _password_reset_rate_limited(request)
        return super().dispatch(request, *args, **kwargs)

    def form_valid(self, form):
        if self.rate_limited:
            return HttpResponseRedirect(self.get_success_url())
        if not settings.DEBUG and not getattr(settings, 'PASSWORD_RESET_EMAIL_CONFIGURED', False):
            logger.error('Password reset email is not configured; request was accepted without disclosing account status.')
            return HttpResponseRedirect(self.get_success_url())
        try:
            return super().form_valid(form)
        except (SMTPException, OSError):
            logger.exception('Password reset email delivery failed.')
            return HttpResponseRedirect(self.get_success_url())


def login_view(request, tab=None):
    if request.user.is_authenticated:
        return redirect(request.GET.get('next') or request.POST.get('next') or '/')

    active_tab = tab or request.POST.get('tab') or request.GET.get('tab') or 'signin'
    signin_error = None
    signup_error = None

    if request.method == 'POST':
        action = request.POST.get('action', 'signin')
        if action == 'signup':
            active_tab = 'signup'
            username = request.POST.get('signup_username', '').strip()
            name = request.POST.get('signup_name', '').strip()
            raw_email = request.POST.get('signup_email', '').strip()
            mobile = request.POST.get('signup_mobile', '').strip()
            normalized_email = raw_email.lower()
            org_name = request.POST.get('signup_org', '').strip()
            password = request.POST.get('signup_password', '')
            confirm_password = request.POST.get('signup_confirm_password', '')

            if not re.fullmatch(r'[A-Za-z0-9_]+', username):
                signup_error = 'Username can contain only letters, numbers and underscores.'
            elif len(username) < 3:
                signup_error = 'Username must be at least 3 characters long.'
            elif not mobile:
                signup_error = 'Mobile Number is required.'
            elif len(re.sub(r'\D', '', mobile)) < 7:
                signup_error = 'Please enter a valid mobile number.'
            elif not normalized_email:
                signup_error = 'Email address is required.'
            elif '@' not in normalized_email or '.' not in normalized_email.split('@')[-1]:
                signup_error = 'Please enter a valid email address.'
            elif not username or not password:
                signup_error = 'Username and password are required.'
            elif len(username) < 3:
                signup_error = 'Username must be at least 3 characters long.'
            elif password != confirm_password:
                signup_error = 'Passwords do not match.'
            elif User.objects.filter(email__iexact=normalized_email).exists() or UserProfile.objects.filter(normalized_email=normalized_email).exists():
                signup_error = 'An account with this email address already exists. Please log in instead.'
            elif mobile and UserProfile.objects.filter(phone=mobile).exists():
                signup_error = 'An account with this mobile number already exists. Please log in instead.'
            elif User.objects.filter(username__iexact=username).exists():
                signup_error = f'Username "{username}" is already registered. Please sign in.'
            else:
                from .validators import validate_strong_password
                try:
                    validate_strong_password(password)
                except ValidationError as ve:
                    signup_error = ve.messages[0] if hasattr(ve, 'messages') else str(ve)

            if not signup_error:
                try:
                    with transaction.atomic():
                        # Final concurrency check inside transaction lock
                        if User.objects.filter(email__iexact=normalized_email).exists() or UserProfile.objects.filter(normalized_email=normalized_email).exists():
                            raise ValidationError('An account with this email address already exists. Please log in instead.')
                        if mobile and UserProfile.objects.filter(phone=mobile).exists():
                            raise ValidationError('An account with this mobile number already exists. Please log in instead.')
                        if User.objects.filter(username__iexact=username).exists():
                            raise ValidationError(f'Username "{username}" is already registered. Please sign in.')

                        user = User.objects.create_user(
                            username=username,
                            email=normalized_email,
                            password=password,
                            first_name=name
                        )
                        company_title = org_name or (f"{name}'s Company" if name else f"{username}'s Company")
                        org = Organization.objects.create(
                            name=company_title,
                            owner=user,
                            email=normalized_email,
                            phone=mobile,
                            state='Kerala'
                        )
                        UserProfile.objects.create(
                            user=user,
                            role=UserProfile.ADMIN,
                            organization=org,
                            phone=mobile,
                            normalized_email=normalized_email
                        )
                        from . import services
                        services.ensure_default_accounts(org)
                        services.log_audit(user, 'signup', 'organization', org.pk, f'User {username} registered company {org.name}')
                        auth_login(request, user)
                        next_url = request.POST.get('next') or request.GET.get('next') or '/'
                        if request.headers.get('x-requested-with') == 'XMLHttpRequest' or request.content_type == 'application/json':
                            return JsonResponse({'status': 'ok', 'redirect': next_url})
                        return redirect(next_url)
                except (IntegrityError, ValidationError, ValueError, OperationalError):
                    logger.exception('Signup failed while creating the account.')
                    if UserProfile.objects.filter(normalized_email=normalized_email).exists() or User.objects.filter(email__iexact=normalized_email).exists():
                        signup_error = 'An account with this email already exists. Please sign in or use another email.'
                    elif User.objects.filter(username__iexact=username).exists():
                        signup_error = 'This username is already taken. Please choose another.'
                    else:
                        signup_error = 'Registration is temporarily unavailable. Please try again shortly.'
                except Exception:
                    logger.exception('Unexpected error while creating a signup account.')
                    signup_error = 'Something went wrong. Please contact support.'

            if signup_error:
                if request.headers.get('x-requested-with') == 'XMLHttpRequest' or request.content_type == 'application/json':
                    return JsonResponse({'error': signup_error, 'message': signup_error}, status=400)
                status_code = 400 if 'already exists' in signup_error else 200
                return render(request, 'registration/login.html', {
                    'tab': active_tab,
                    'signin_error': signin_error,
                    'signup_error': signup_error,
                    'signup_username': username,
                    'signup_name': name,
                    'signup_email': raw_email,
                    'signup_mobile': mobile,
                    'signup_org': org_name,
                    'next': request.GET.get('next') or request.POST.get('next') or '/',
                }, status=status_code)
        else:
            active_tab = 'signin'
            username_or_email = request.POST.get('username', '').strip()
            password = request.POST.get('password', '')

            # Support login by username OR email address
            auth_username = username_or_email
            if '@' in username_or_email:
                matched_user = User.objects.filter(email__iexact=username_or_email.lower()).first()
                if matched_user:
                    auth_username = matched_user.username

            user = authenticate(request, username=auth_username, password=password)
            if user is not None:
                if user.is_active:
                    profile = getattr(user, 'profile', None)
                    if not profile:
                        if user.is_superuser:
                            org = Organization.objects.first()
                            UserProfile.objects.create(
                                user=user,
                                role=UserProfile.ADMIN,
                                organization=org,
                                normalized_email=(user.email or '').strip().lower()
                            )
                        else:
                            company_title = f"{user.get_full_name() or user.username}'s Company"
                            org = Organization.objects.create(
                                name=company_title,
                                owner=user,
                                email=(user.email or '').strip().lower() or f"{user.username}@company.com",
                                state='Kerala'
                            )
                            UserProfile.objects.create(
                                user=user,
                                role=UserProfile.ADMIN,
                                organization=org,
                                normalized_email=(user.email or '').strip().lower()
                            )
                            from . import services
                            services.ensure_default_accounts(org)
                    elif not profile.organization and not user.is_superuser:
                        company_title = f"{user.get_full_name() or user.username}'s Company"
                        org = Organization.objects.create(
                            name=company_title,
                            owner=user,
                            email=(user.email or '').strip().lower() or f"{user.username}@company.com",
                            state='Kerala'
                        )
                        profile.organization = org
                        if user.email:
                            profile.normalized_email = user.email.strip().lower()
                        profile.save(update_fields=['organization', 'normalized_email'])
                        from . import services
                        services.ensure_default_accounts(org)
                    auth_login(request, user)
                    next_url = request.POST.get('next') or request.GET.get('next') or '/'
                    return redirect(next_url)
                else:
                    signin_error = 'Your account has been deactivated. Please contact an administrator.'
            else:
                signin_error = 'Authentication failed: Incorrect username or password.'

    return render(request, 'registration/login.html', {
        'tab': active_tab,
        'signin_error': signin_error,
        'signup_error': signup_error,
        'next': request.GET.get('next') or request.POST.get('next') or '/',
    })

@login_required
@ensure_csrf_cookie
def index(request):
    return render(request, 'index.html')


def accept_invitation_view(request, token):
    digest = hashlib.sha256(token.encode('utf-8')).hexdigest()
    invitation = UserInvitation.objects.filter(
        Q(token=digest) | Q(token=token)
    ).select_related('organization', 'role', 'invited_by').first()
    if not invitation:
        return render(request, 'registration/invitation_accept.html', {
            'error': 'This invitation link is invalid or has already been used.',
        }, status=404)
    if invitation.status != 'invited':
        return render(request, 'registration/invitation_accept.html', {
            'error': 'This invitation is no longer available.',
        }, status=410)
    if invitation.expires_at and invitation.expires_at <= timezone.now():
        invitation.status = 'expired'
        invitation.save(update_fields=['status'])
        return render(request, 'registration/invitation_accept.html', {
            'error': 'This invitation has expired. Ask the organization administrator to send a new one.',
        }, status=410)

    account = get_user_model().objects.filter(email__iexact=invitation.email).first()
    account_profile = UserProfile.objects.filter(user=account).first() if account else None
    placeholder_account = bool(
        account_profile
        and account_profile.status == 'invited'
        and account_profile.organization_id == invitation.organization_id
    )
    if account and not placeholder_account and not request.user.is_authenticated:
        return redirect(f'/login/?next={request.path}')
    if account and request.user.is_authenticated and request.user.pk != account.pk:
        return render(request, 'registration/invitation_accept.html', {
            'invitation': invitation,
            'error': 'Sign in with the account invited at this email address to accept.',
        }, status=403)
    if request.user.is_authenticated and not account:
        return render(request, 'registration/invitation_accept.html', {
            'invitation': invitation,
            'error': 'Sign out before accepting this invitation with a new account.',
        }, status=403)

    error = None
    if request.method == 'POST':
        if not request.POST.get('csrfmiddlewaretoken'):
            error = 'Your session expired. Refresh the page and try again.'
        else:
            try:
                with transaction.atomic():
                    invitation = UserInvitation.objects.select_for_update().select_related(
                        'organization', 'role', 'invited_by'
                    ).get(pk=invitation.pk)
                    if invitation.status != 'invited' or (
                        invitation.expires_at and invitation.expires_at <= timezone.now()
                    ):
                        raise ValidationError('This invitation is no longer available.')

                    User = get_user_model()
                    account = User.objects.filter(email__iexact=invitation.email).first()
                    account_profile = UserProfile.objects.filter(user=account).first() if account else None
                    placeholder_account = bool(
                        account_profile
                        and account_profile.status == 'invited'
                        and account_profile.organization_id == invitation.organization_id
                    )
                    if account and not placeholder_account:
                        if not request.user.is_authenticated or request.user.pk != account.pk:
                            raise ValidationError('Sign in with the account invited at this email address.')
                        if not account.is_active:
                            raise ValidationError('This account is inactive. Contact an administrator.')
                    else:
                        password = request.POST.get('password', '')
                        confirm_password = request.POST.get('confirm_password', '')
                        if not password or password != confirm_password:
                            raise ValidationError('Enter matching passwords.')
                        from .validators import validate_strong_password
                        validate_strong_password(password, user=account)
                        if account:
                            account.set_password(password)
                            account.is_active = True
                            account.save(update_fields=['password', 'is_active'])
                        else:
                            name = (invitation.name or '').strip()
                            parts = name.split(' ', 1)
                            base_username = invitation.email.split('@', 1)[0]
                            username = base_username
                            while User.objects.filter(username__iexact=username).exists():
                                username = f'{base_username}_{secrets.token_hex(3)}'
                            account = User.objects.create_user(
                                username=username,
                                email=invitation.email,
                                first_name=parts[0] if parts else '',
                                last_name=parts[1] if len(parts) > 1 else '',
                                password=password,
                            )

                    role = invitation.role
                    if role and role.organization_id != invitation.organization_id:
                        role = None
                    role_name = role.name.lower() if role else 'staff'
                    profile = UserProfile.objects.filter(user=account).first()
                    if profile and profile.organization_id == invitation.organization_id:
                        profile.role = role_name
                        profile.custom_role = role
                        profile.status = 'active'
                        profile.normalized_email = invitation.email
                        profile.save(update_fields=['role', 'custom_role', 'status', 'normalized_email'])
                    elif profile and not profile.organization_id:
                        profile.organization = invitation.organization
                        profile.role = role_name
                        profile.custom_role = role
                        profile.status = 'active'
                        profile.normalized_email = invitation.email
                        profile.save(update_fields=['organization', 'role', 'custom_role', 'status', 'normalized_email'])
                    elif not profile:
                        UserProfile.objects.create(
                            user=account,
                            organization=invitation.organization,
                            role=role_name,
                            custom_role=role,
                            status='active',
                            normalized_email=invitation.email,
                        )
                    permissions = role.permissions if role else {}
                    OrganizationMembership.objects.update_or_create(
                        user=account,
                        organization=invitation.organization,
                        defaults={
                            'role': role_name,
                            'custom_role': role,
                            'permissions': permissions,
                            'status': 'active',
                        },
                    )
                    invitation.status = 'active'
                    invitation.token = secrets.token_hex(32)
                    invitation.save(update_fields=['status', 'token'])
                    from . import services
                    services.log_audit(
                        account, 'accept', 'UserInvitation', invitation.pk,
                        f"Accepted invitation to {invitation.organization.name} as {invitation.role_name}",
                        org=invitation.organization,
                    )
                if not request.user.is_authenticated:
                    auth_login(request, account)
                return redirect('/')
            except (ValidationError, IntegrityError) as exc:
                if isinstance(exc, ValidationError) and getattr(exc, 'messages', None):
                    error = exc.messages[0]
                else:
                    logger.exception('Invitation acceptance failed due to a database conflict.')
                    error = 'The invitation could not be accepted. Please try again or contact the administrator.'
            except OperationalError:
                logger.exception('Invitation acceptance failed due to a database error.')
                error = 'The invitation could not be accepted right now. Please try again shortly.'

    return render(request, 'registration/invitation_accept.html', {
        'invitation': invitation,
        'existing_account': bool(account and not placeholder_account),
        'error': error,
        'can_accept': True,
    })


def custom_404_view(request, exception=None):
    from django.http import JsonResponse, HttpResponseNotFound
    if request.path.startswith('/api/'):
        return JsonResponse({'error': 'Resource not found', 'message': 'The requested endpoint does not exist.'}, status=404)
    return HttpResponseNotFound('<!DOCTYPE html><html><head><title>404 Not Found</title></head><body style="font-family:sans-serif;text-align:center;padding:50px;"><h1>404 - Page Not Found</h1><p>The requested resource could not be found.</p><a href="/">Return to Home</a></body></html>')

def custom_500_view(request):
    from django.http import JsonResponse, HttpResponseServerError
    if request.path.startswith('/api/'):
        return JsonResponse({'error': 'Server error', 'message': 'An unexpected server error occurred.'}, status=500)
    return HttpResponseServerError('<!DOCTYPE html><html><head><title>500 Internal Error</title></head><body style="font-family:sans-serif;text-align:center;padding:50px;"><h1>500 - Server Error</h1><p>An unexpected server error occurred. Please contact system support.</p><a href="/">Return to Home</a></body></html>')
