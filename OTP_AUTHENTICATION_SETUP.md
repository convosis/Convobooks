# CONVOSIS Books – Complete OTP Authentication System

This document outlines the architecture, workflows, environment configurations, and security policies for the OTP (One-Time Password) Authentication System in CONVOSIS Books.

---

## 1. Architecture Overview

- **Frontend**: Responsive 6-digit OTP UI matching Convosis Books design tokens, auto-advance on keystroke, Backspace navigation, multi-digit clipboard paste, 60-second resend countdown, and 5-minute expiry timer.
- **Backend**: Django 5.2 + Django REST Framework endpoints.
- **Database**: PostgreSQL with hashed OTPs (`pbkdf2_sha256`), attempt counts, expiry timestamps, single-use flags, and rate-limiting audit logs.
- **Email Delivery**: Brevo (Sendinblue) Transactional API v3 / SMTP with branded HTML templates and security advisories.
- **SMS Delivery**: MSG91 API v5 with fallback to development/test mocks when environment variables are unset.
- **Multi-Tenancy**: Organization boundaries are strictly isolated; cross-tenant modification or verification is strictly prohibited.

---

## 2. Environment Variables Configuration

Set these variables in your deployment environment or `.env` file:

### Brevo (Transactional Email Delivery)
| Variable | Description | Default / Example |
|---|---|---|
| `BREVO_API_KEY` | Brevo API v3 key (`xkeysib-...`); use this or configure SMTP | *Optional when SMTP is configured* |
| `EMAIL_HOST` | Brevo SMTP server | `smtp-relay.brevo.com` |
| `EMAIL_PORT` | SMTP port | `587` |
| `EMAIL_USE_TLS` | Enable STARTTLS on port 587 | `true` |
| `EMAIL_HOST_USER` | Brevo SMTP login | *Required for SMTP; keep secret* |
| `EMAIL_HOST_PASSWORD` | Brevo SMTP key (not the API key) | *Required for SMTP; keep secret* |
| `BREVO_SENDER_EMAIL` | Verified sender address in Brevo | *Required; verify it in Brevo first* |
| `BREVO_SENDER_NAME` | Display name of the sender | `CONVOSIS Books` |

Email dispatch fails explicitly when neither the Brevo API nor complete SMTP credentials are configured. It does not treat Django's in-memory development backend as successful delivery.

### MSG91 (SMS OTP Delivery)
| Variable | Description | Default / Example |
|---|---|---|
| `MSG91_AUTH_KEY` | MSG91 Authentication key | *Optional in Dev* |
| `MSG91_TEMPLATE_ID` | MSG91 / DLT approved OTP template ID | `64b...` |
| `MSG91_SENDER_ID` | 6-character registered sender ID | `CONVOS` |
| `MSG91_OTP_EXPIRY_MINUTES` | OTP expiry configured in MSG91 | `5` |

### OTP Security & Policies
| Variable | Description | Default |
|---|---|---|
| `OTP_EXPIRY_MINUTES` | Validity period of generated OTP | `5` |
| `OTP_MAX_FAILED_ATTEMPTS` | Maximum allowed failed attempts before code locking | `5` |
| `OTP_RESEND_COOLDOWN_SECONDS` | Cooldown period between resend requests | `60` |
| `OTP_MAX_PER_HOUR` | Maximum requests allowed per target per hour | `5` |

---

## 3. Implemented Workflows & API Endpoints

### 3.1. Signup & Registration with Email Verification
- **Endpoint**: `POST /api/auth/register-with-otp/`
- **Payload**: `username`, `name`, `email`, `mobile`, `org_name`, `password`, `confirm_password`
- **Behavior**:
  - Validates email and mobile format.
  - Prevents duplicate email and mobile registrations.
  - Creates the user in an inactive status (`is_active=False`, `is_email_verified=False`).
  - Generates a 6-digit cryptographically secure OTP and sends it to the user's email.
- **Verification Endpoint**: `POST /api/auth/otp/verify/`
  - Validates the 6 digits.
  - Activates the user account (`is_active=True`, `is_email_verified=True`, `status='active'`).
  - Logs the user in and redirects to the workspace.

### 3.2. Forgot Password Flow
- **Request Endpoint**: `POST /api/auth/forgot-password/`
  - Accepts `email`. Sends 6-digit OTP to the registered account.
- **Verify Endpoint**: `POST /api/auth/otp/verify/`
  - Verifies code and returns a secure, 15-minute single-use `reset_token`.
- **Reset Endpoint**: `POST /api/auth/reset-password/`
  - Accepts `email`, `reset_token`, `new_password`, `confirm_password`.
  - Enforces minimum 6-character password strength.
  - Updates password, invalidates all existing active user sessions, and sends a password change confirmation email.

### 3.3. Change Email & Mobile Number (In-App)
- **Endpoint**: `POST /api/auth/change-contact/` (Requires Authenticated Session)
- **Step 1 (Request)**: `{"type": "email"|"mobile", "step": "request", "new_value": "..."}`
  - Validates format and checks for duplicates.
  - Dispatches OTP to new email / phone.
- **Step 2 (Verify)**: `{"type": "email"|"mobile", "step": "verify", "new_value": "...", "otp": "..."}`
  - Updates contact info on User / UserProfile and marks verified only upon successful OTP verification.

### 3.4. Organization User Invitations
- **Create**: `POST /api/settings/users/invite/` (organization administrator only).
  - Sends the expiring acceptance link through the configured Brevo or SMTP transactional-email provider.
  - Returns an invitation ID and provider acceptance status, not the bearer token.
- **Accept**: `GET/POST /invitation/<token>/`.
  - New invitees create a password; registered invitees must sign in with the invited account.
  - Successful acceptance activates organization membership and consumes the token. Links expire after seven days.
- **Resend / revoke**: `POST /api/settings/users/invite/<id>/resend/` and `POST /api/settings/users/invite/<id>/revoke/`.
  - Resending rotates the token and expiry; revocation invalidates the outstanding link.
- Invitation email delivery requires either a configured Brevo API key or complete SMTP credentials. Missing configuration or provider rejection returns an error and does not report success.

---

## 4. Security Highlights

1. **No Plain-Text Storage**: OTP codes are hashed via PBKDF2 with SHA-256 before storage in `OTPVerification`.
2. **Never Leaked in Responses**: Plain OTPs are never returned in JSON responses or displayed in frontend scripts.
3. **Attempt Limiting**: Exceeding 5 incorrect attempts immediately locks and invalidates the verification record.
4. **Single-Use**: Upon successful verification, records are marked `is_consumed=True`.
5. **Cooldown & Rate-Limiting**: 60-second resend cooldown and 5 requests/hour throttle prevent SMS/email flooding.
6. **Explicit Delivery Failures**: Email delivery errors are surfaced to the caller; an in-memory development backend is never reported as a delivered email.
