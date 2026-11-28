# EV Grid general partner policy

The owner-requested general policy is available at `/partner-policy`, with the dated acceptance copy at `/partner-policy/2026-11-28-v1`. It covers partner duties, electrical/access safety, transparent pricing and commissions, cancellations/refunds, provider-dependent payouts, privacy and verification data, review/appeal options, and future policy changes. It uses the existing typography, public navbar and responsive page styling.

Links are included in the public footer, collaborator landing page, Google registration screen and application review step. The policy does not set a commission percentage, guarantee income, promise live payment/refund processing or automatically approve an application. Current application/private-workspace use is described as free; fees for future paid services must be disclosed and agreed separately. Partner support uses the existing optional `PARTNER_SUPPORT_EMAIL` and application-status support options rather than inventing a contact address.

## Enable application policy links

After the Phase 2 onboarding migration, review and run `db/migrations/20261128_partner_policy.sql` in Supabase. Deploy the frontend containing the new page when enabling these links on a hosted environment. The transactional, rerunnable migration sets unconfigured host/station requirements to version `2026-11-28-v1` and connects the five required policy keys:

```text
terms        /partner-policy/2026-11-28-v1#terms
privacy      /partner-policy/2026-11-28-v1#privacy
safety       /partner-policy/2026-11-28-v1#safety
commission   /partner-policy/2026-11-28-v1#commission
cancellation /partner-policy/2026-11-28-v1#cancellation
```

These are first-party relative links, so the same acceptance version works locally and on the real deployment domain. The new policy migration is the operator-selected replacement for Phase 2's deliberately unconfigured defaults. Already configured/custom policies are preserved; the migration does not silently replace an existing published agreement.

Refresh an open application after updating its requirements. Applicants must explicitly accept the exact current policy version. The interface and existing server/database checks reject missing or outdated acceptance. The migration does not change consent records, check a box for users, submit applications, grant roles, change document requirements or publish locations.

## Later revisions

Policy content is stored in `frontend/lib/partner-policy.ts`, keyed by version. Preserve accepted entries. Add a new dated entry, update the current version, and update the relevant requirements to the new version with new versioned links. `/partner-policy` shows the current entry; existing dated URLs continue to show the agreement applicants accepted. Do not edit an accepted version in place. Review the wording against actual operating/support/payment processes and applicable requirements when those services or policies change.

No new credentials are needed. No live database migration, applicant acceptance, commit, push or production deployment was performed by the agent. Local page/link and build checks do not establish legal compliance for every jurisdiction or exercise a live applicant submission.
