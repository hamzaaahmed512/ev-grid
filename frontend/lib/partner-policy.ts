export const currentPartnerPolicyVersion = '2026-11-28-v1';
export const partnerPolicyLabels: Record<string,string> = {terms:'Partner terms',privacy:'Privacy & verification data',safety:'Charging safety',commission:'Pricing & commission',cancellation:'Cancellations & refunds'};
export const partnerPolicyHref = `/partner-policy/${currentPartnerPolicyVersion}`;

type PolicySection = { id: string; title: string; paragraphs: readonly string[] };
type PartnerPolicy = { version: string; effectiveDate: string; sections: readonly PolicySection[] };

// Keep accepted versions unchanged. Add a new entry and update the current version for later revisions.
export const partnerPolicies: Readonly<Record<string, PartnerPolicy>> = {
  '2026-11-28-v1': {
    version: '2026-11-28-v1', effectiveDate: '2026-11-28', sections: [
      { id: 'terms', title: 'Partner terms & responsibilities', paragraphs: [
        'This policy applies to individuals sharing private chargers and businesses operating charging stations through EV Grid. It sets the general conditions for partner applications and use of partner tools. Any booking-specific terms must be shown before the booking is confirmed. Rights that cannot be limited under applicable law remain unaffected.',
        'Use your own EV Grid account, protect your sign-in details, and provide accurate identity, contact, property, business and equipment information. You must own the charger and location, or have the necessary permission to operate them. Keep required authorizations current and tell us when ownership, access, location or equipment changes.',
        'Google or email verification confirms account access; it does not approve a partner application. Application approval, equipment and location verification, publication, and payment setup are separate steps. Do not describe an unapproved or unpublished listing as available through EV Grid.',
        'Keep availability, access instructions and advertised prices accurate. Honor confirmed reservations, provide the service described, and treat drivers respectfully. Misleading listings, unauthorized use of property, fraud, harassment, discrimination and misuse of another person’s documents are not permitted.',
      ] },
      { id: 'safety', title: 'Charging safety & access', paragraphs: [
        'Offer only equipment that is suitable for its intended use and maintained according to the manufacturer’s instructions. Arrange installation, inspection, repair and any required certification through appropriately qualified professionals. Keep the permissions, electrical documents and safety records relevant to your location.',
        'Provide safe, clearly described parking and access. Identify material access restrictions before a driver books. Do not obstruct emergency routes or encourage unsafe adapters, improvised wiring, overloaded circuits or use of damaged equipment.',
        'If you suspect an electrical fault, unsafe conditions or damage, stop offering the affected equipment, mark it unavailable, and arrange a qualified inspection. Do not resume use until the problem has been addressed. In immediate danger, prioritize personal safety and contact the appropriate emergency services.',
        'EV Grid’s application review does not replace a professional electrical inspection or certify the safety of an installation. Significant changes to ownership, location or electrical equipment require a fresh review before the changed listing can be offered through the platform.',
      ] },
      { id: 'commission', title: 'Prices, commission & charges', paragraphs: [
        'Applying to become a partner and using the current private partner workspace carry no EV Grid application or workspace fee. Proposed prices saved during onboarding do not themselves create a charge or activate paid bookings.',
        'Before any paid service is enabled, EV Grid must disclose the applicable platform commission, subscription charge, payment-processing charge or payout fee and obtain the partner’s agreement. This policy does not set a fixed commission percentage or authorize an undisclosed deduction.',
        'Show the full applicable price before a customer confirms a booking, including any electricity, time, parking, idle or other permitted charges. Do not add an unexpected fee after confirmation. Price changes apply to later bookings unless the customer explicitly agrees otherwise.',
        'You are responsible for your operating costs and any taxes, permissions or obligations that apply to your activities. Earnings illustrations are estimates, not promises of demand, income or profit.',
      ] },
      { id: 'cancellation', title: 'Cancellations, refunds & disputes', paragraphs: [
        'Under this general policy, a driver may cancel before the scheduled start without an EV Grid cancellation fee. Any different cancellation terms must be clearly presented and agreed before the booking is confirmed; they cannot be imposed retrospectively.',
        'If you cannot provide a confirmed reservation, inform the driver promptly through the available platform or support channel and cancel the reservation. Do not cancel simply to obtain a higher price. Changing opening hours or blocking a date does not remove an existing reservation: honor it or follow the available cancellation process.',
        'Where a payment has been collected, charges for a service that was not provided should be reviewed for refund. Do not charge for electricity that was not delivered. After a session starts, any refund assessment should consider the service actually supplied and the terms accepted for that booking.',
        'Report charging faults, access failures, no-shows or billing disagreements with the booking reference and relevant evidence. Do not post private identity documents or payment details publicly. Refunds, when applicable, must use the actual configured payment process; this policy does not claim that automatic refunds or payments are already available.',
      ] },
      { id: 'payouts', title: 'Payments & payouts', paragraphs: [
        'Partner approval does not create a wallet balance or guarantee payment. Paid bookings and withdrawals are available only when an authorized payment and payout service has been configured for the relevant activity.',
        'Complete any required account-holder and payout verification through the approved process before requesting a withdrawal. The applicable fees, timing and any dispute-related restrictions must be disclosed before that service is used.',
        'Never provide banking passwords, PINs, card security codes or one-time authentication codes in a partner application, listing or support message. EV Grid’s current application forms do not collect these credentials.',
      ] },
      { id: 'privacy', title: 'Partner privacy & verification data', paragraphs: [
        'Partner applications may include your account name and email, contact details, identity and authorization documents, property or business information, exact location and access instructions, equipment photographs, pricing, availability, reservation records and review history. Provide only information needed for your application or operation, and avoid including unrelated people or sensitive documents in charger photographs.',
        'EV Grid uses this information to verify applications, manage account permissions and listings, support reservations, prevent abuse, resolve disputes and maintain operational records. Necessary information may be processed by the hosting, authentication, storage and other service providers used for those purposes. Google sign-in and optional map services also operate under their own privacy terms.',
        'Verification documents and private application information are restricted to the applicant, authorized reviewers and necessary service providers. They are not public listing content. New private residential proposals remain private during review. Publishing a listing or providing booking access requires a separate authorized step; only the details needed for that purpose should be shared with the relevant customers.',
        'Do not use driver information for unsolicited marketing, sell it, publish it, or share it with people who do not need it to fulfill the reservation. Protect access instructions and other information entrusted to you.',
        'Contact EV Grid to request access, correction, account closure or deletion of your information. Requests are assessed alongside legitimate security, dispute, accounting and legal record-keeping needs. Records should be kept only for as long as needed for those purposes; closing an account does not automatically erase records that must be retained.',
      ] },
      { id: 'review', title: 'Reviews, restrictions & policy updates', paragraphs: [
        'EV Grid may request additional information, reject an incomplete or unsuitable application, or restrict partner tools and listings where there are safety, security, fraud or material policy concerns. Review feedback and required actions are provided through the available application or support channel. Partner restrictions do not automatically remove ordinary driver access unless a separate account restriction applies.',
        'You may ask for a decision to be reviewed by supplying your application or booking reference and relevant supporting information through the support contact shown on your application status page. Do not send passwords, PINs or authentication codes.',
        'Policy changes are published with a new version and effective date. Material changes to fees, privacy commitments or partner duties require a new review and acceptance before the changed service is enabled. The application records the policy version accepted; this dated version remains available for reference.',
      ] },
    ],
  },
};
