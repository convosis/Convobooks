import json

from django.core.management.base import BaseCommand
from django.db.models import Q, Sum

from books.models import (
    Invoice,
    Journal,
    Quote,
    SalesOrder,
    StockMovement,
)


class Command(BaseCommand):
    help = (
        'Read-only report of duplicate and reference-only Quote/Sales Order '
        'conversion relationships. Run after migration 0104; if migration 0105 '
        'is blocked by historical conflicts, run this before resolving them.'
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--format',
            choices=('json',),
            default='json',
            help='Output format (default: json).',
        )

    def handle(self, *args, **options):
        entries = []
        for quote in Quote.objects.select_related(
            'organization', 'customer', 'converted_to_invoice',
            'converted_to_sales_order',
        ).order_by('organization_id', 'pk'):
            entry = self._quote_entry(quote)
            if entry:
                entries.append(entry)

        for order in SalesOrder.objects.select_related(
            'organization', 'customer', 'converted_to_invoice',
        ).order_by('organization_id', 'pk'):
            entry = self._sales_order_entry(order)
            if entry:
                entries.append(entry)

        report = {
            'summary': {
                'groups_requiring_review': len(entries),
                'ambiguous_groups': sum(
                    1 for entry in entries if entry['manual_review_required']
                ),
            },
            'groups': entries,
        }
        self.stdout.write(json.dumps(report, indent=2, default=str))

    def _quote_entry(self, quote):
        destinations = {}
        references = {
            value.strip() for value in (quote.number, quote.reference_number)
            if value and value.strip()
        }
        linked_orders = SalesOrder.objects.filter(
            organization_id=quote.organization_id, source_quote_id=quote.pk
        )
        linked_invoices = Invoice.objects.filter(
            organization_id=quote.organization_id,
            source_quote_id=quote.pk,
            source_sales_order__isnull=True,
        )
        if quote.converted_to_sales_order_id:
            linked_orders = linked_orders | SalesOrder.objects.filter(
                pk=quote.converted_to_sales_order_id,
                organization_id=quote.organization_id,
            )
        if quote.converted_to_invoice_id:
            linked_invoices = linked_invoices | Invoice.objects.filter(
                pk=quote.converted_to_invoice_id,
                organization_id=quote.organization_id,
            )

        for order in linked_orders.distinct().select_related('customer'):
            destinations[('Sales Order', order.pk)] = self._document_record(
                order, 'Sales Order'
            )
        for invoice in linked_invoices.distinct().select_related('customer'):
            destinations[('Invoice', invoice.pk)] = self._document_record(
                invoice, 'Invoice'
            )

        if references:
            for order in SalesOrder.objects.filter(
                organization_id=quote.organization_id,
                customer_id=quote.customer_id,
                source_quote__isnull=True,
                order_number__in=references,
            ).select_related('customer'):
                destinations.setdefault(
                    ('Sales Order', order.pk),
                    self._document_record(order, 'Sales Order', reference_only=True),
                )
            for invoice in Invoice.objects.filter(
                organization_id=quote.organization_id,
                customer_id=quote.customer_id,
                source_quote__isnull=True,
                source_sales_order__isnull=True,
                order_number__in=references,
            ).select_related('customer'):
                destinations.setdefault(
                    ('Invoice', invoice.pk),
                    self._document_record(invoice, 'Invoice', reference_only=True),
                )

        records = list(destinations.values())
        manual_review = any(row['reference_only'] for row in records)
        if len(records) < 2 and not manual_review:
            return None
        return {
            'source_type': 'Quote',
            'source_id': quote.pk,
            'source_number': quote.number,
            'customer': quote.customer.name,
            'organization_id': quote.organization_id,
            'organization': quote.organization.name if quote.organization_id else '',
            'branch': quote.branch,
            'status': quote.status,
            'manual_review_required': manual_review,
            'destinations': records,
        }

    def _sales_order_entry(self, order):
        destinations = {}
        linked_invoices = Invoice.objects.filter(
            organization_id=order.organization_id,
            source_sales_order_id=order.pk,
        )
        linked_invoices = linked_invoices | Invoice.objects.filter(
            organization_id=order.organization_id,
            source_delivery_challan__source_sales_order_id=order.pk,
        )
        if order.converted_to_invoice_id:
            linked_invoices = linked_invoices | Invoice.objects.filter(
                pk=order.converted_to_invoice_id,
                organization_id=order.organization_id,
            )
        for invoice in linked_invoices.distinct().select_related('customer'):
            destinations[('Invoice', invoice.pk)] = self._document_record(
                invoice, 'Invoice'
            )

        reference_invoices = Invoice.objects.filter(
            organization_id=order.organization_id,
            customer_id=order.customer_id,
            source_quote__isnull=True,
            source_sales_order__isnull=True,
        ).filter(
            # Reference-only matches are evidence for review, not source links.
            Q(order_number=order.number)
            | Q(source_delivery_challan__reference_number=order.number),
        )
        for invoice in reference_invoices.select_related('customer'):
            destinations.setdefault(
                ('Invoice', invoice.pk),
                self._document_record(invoice, 'Invoice', reference_only=True),
            )

        records = list(destinations.values())
        manual_review = any(row['reference_only'] for row in records)
        if len(records) < 2 and not manual_review:
            return None
        return {
            'source_type': 'Sales Order',
            'source_id': order.pk,
            'source_number': order.number,
            'customer': order.customer.name,
            'organization_id': order.organization_id,
            'organization': order.organization.name if order.organization_id else '',
            'branch': order.branch,
            'status': order.status,
            'manual_review_required': manual_review,
            'destinations': records,
        }

    def _document_record(self, document, document_type, reference_only=False):
        result = {
            'type': document_type,
            'id': document.pk,
            'number': document.number,
            'customer': document.customer.name,
            'organization_id': document.organization_id,
            'branch': document.branch,
            'status': document.status,
            'amount': str(document.total),
            'reference_only': reference_only,
        }
        if not isinstance(document, Invoice):
            return result

        result.update({
            'payment_status': document.status,
            'paid_amount': str(document.paid_amount),
            'balance_due': str(document.balance_due),
            'payments': [
                {
                    'id': allocation.payment_id,
                    'number': allocation.payment.number,
                    'status': allocation.payment.status,
                    'amount': str(allocation.payment.amount),
                    'allocated_amount': str(allocation.amount),
                }
                for allocation in document.allocations.select_related('payment')
            ],
            'retainer_allocations': [
                {
                    'id': allocation.retainer_id,
                    'number': allocation.retainer.number,
                    'amount': str(allocation.amount),
                }
                for allocation in document.retainer_allocations.select_related('retainer')
            ],
            'tax': {
                'cgst': str(document.cgst),
                'sgst': str(document.sgst),
                'igst': str(document.igst),
                'tds': str(document.tds_amount),
                'tcs': str(document.tcs_amount),
            },
        })
        journals = Journal.objects.filter(
            organization_id=document.organization_id,
            reference=document.number,
        ).order_by('date', 'pk')
        result['ledger_postings'] = []
        for journal in journals:
            totals = journal.items.aggregate(
                debits=Sum('debit'), credits=Sum('credit')
            )
            result['ledger_postings'].append({
                'id': journal.pk,
                'number': journal.number,
                'entry_type': journal.entry_type,
                'status': journal.status,
                'debits': str(totals['debits'] or 0),
                'credits': str(totals['credits'] or 0),
                'items': [
                    {
                        'account_code': item.account.code,
                        'account': item.account.name,
                        'debit': str(item.debit),
                        'credit': str(item.credit),
                        'description': item.description,
                    }
                    for item in journal.items.select_related('account')
                ],
            })

        result['inventory_movements'] = [
            {
                'id': movement.pk,
                'item_id': movement.item_id,
                'item': movement.item.name,
                'kind': movement.kind,
                'change': str(movement.change),
                'warehouse_id': movement.warehouse_id,
                'warehouse': movement.warehouse.name if movement.warehouse_id else '',
                'reason': movement.reason,
            }
            for movement in StockMovement.objects.filter(
                organization_id=document.organization_id,
                reference=document.number,
            ).select_related('item', 'warehouse').order_by('date', 'pk')
        ]
        return result
