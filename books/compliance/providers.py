from abc import ABC, abstractmethod


class ProviderOperationError(Exception):
    def __init__(self, message, *, code='provider_error'):
        super().__init__(message)
        self.code = code


class GSTComplianceProvider(ABC):
    """Contract implemented by authorized, version-specific NIC/GSP/IRP adapters."""

    @abstractmethod
    def test_connection(self, credentials, environment):
        raise NotImplementedError

    @abstractmethod
    def submit_einvoice(self, payload, credentials, environment, idempotency_key):
        raise NotImplementedError

    @abstractmethod
    def submit_eway_bill(self, payload, credentials, environment, idempotency_key):
        raise NotImplementedError

    @abstractmethod
    def fetch_document(self, document_type, government_id, credentials, environment):
        raise NotImplementedError

    @abstractmethod
    def cancel_document(self, document_type, government_id, reason, credentials, environment):
        raise NotImplementedError


_PROVIDERS = {}


def register_provider(provider_id, adapter):
    provider_id = str(provider_id or '').strip().lower()
    if not provider_id or not isinstance(adapter, GSTComplianceProvider):
        raise ValueError('Register a provider ID and GSTComplianceProvider adapter.')
    if provider_id in _PROVIDERS:
        raise ValueError(f'GST compliance provider {provider_id!r} is already registered.')
    _PROVIDERS[provider_id] = adapter


def get_provider(provider_id):
    return _PROVIDERS.get(str(provider_id or '').strip().lower())


def available_providers():
    return tuple(sorted(_PROVIDERS))
