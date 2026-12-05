# Security and deployment

Credentials must remain in Google Cloud Secret Manager. Never commit secret values, customer data, or local environment files.

Copy `.firebaserc.example` to `.firebaserc` and set your own Firebase project ID before deploying. The local file is ignored by Git.

The template, debug-send, health, and diagnostics functions require authenticated IAM invocation (`invoker: "private"`). Grant invocation only to trusted operators. Do not make these functions public.

Both webhook handlers require valid provider signatures. Configure `SIMPLYBOOK_WEBHOOK_SIGNING_SECRET` and `WHATSAPP_APP_SECRET` in Secret Manager before deploying. The previous signature-enforcement environment toggles no longer disable verification.

Source changes do not change an existing deployment until deployed. Verify deployed Cloud Run/Functions IAM policies and webhook delivery after deployment. Do not test by sending real customer messages or creating real bookings.

Older deployments may have logged customer data and partial tokens. Review Cloud Logging access and retention; rotate credentials if exposure is suspected. Repository cleanup does not remove Cloud Logging records or copies held outside this repository.

Report vulnerabilities privately to the repository owner through GitHub. Do not post credentials or customer details in public issues.
