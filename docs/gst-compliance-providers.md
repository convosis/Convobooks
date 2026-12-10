# GST compliance provider configuration

e-Invoice and e-Way Bill credentials are stored per organization, GST registration, service, provider, and environment. The API only returns whether credentials are configured; it never returns credential values.

## Encryption key

Set `COMPLIANCE_CREDENTIAL_ENCRYPTION_KEY` in the deployment secret manager before an administrator saves provider credentials. Generate a dedicated Fernet key with:

```powershell
.\.venv\Scripts\python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Do not commit the generated value, put it in frontend configuration, reuse `DJANGO_SECRET_KEY`, or send it through chat. Back up the key separately: ciphertext cannot be decrypted without the same key. If the key is absent or invalid, credential writes and credential-dependent operations fail closed.

## Provider lifecycle

The adapter contract is `books.compliance.providers.GSTComplianceProvider`. A provider implementation must be authorized, version-specific, registered in the backend, mask provider errors, and implement authenticated connection checks and the document operations in that contract. No production provider adapter is currently registered. Entering a provider identifier does not establish a connection or allow a statutory document to be issued.

Production configurations remain disabled until a sandbox connection is confirmed, production credentials are configured, and an administrator uses the explicit production-approval action. The existing e-Invoice and e-Way Bill generation routes continue to reject submissions with HTTP 503 when no authorized provider integration is available; no IRN, signed QR code, or E-Way Bill number is fabricated.

## Official references

- [GST e-Way Bill portal](https://ewaybillgst.gov.in/)
- [GST e-Way Bill API documentation](https://docs.ewaybillgst.gov.in/)
- [GST e-Invoice portal](https://einvoice.gst.gov.in/)

The e-Way Bill documentation host rejected automated retrieval during this change, and the e-Way Bill portal could not be fetched in this environment. Do not treat this configuration layer as statutory rules validation or a production-ready provider integration. Verify the current portal schema, notifications, state-specific rules, and authorized provider contract before registering an adapter.
