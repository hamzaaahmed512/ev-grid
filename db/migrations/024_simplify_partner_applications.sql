BEGIN;

UPDATE public.partner_requirements
SET required_fields=ARRAY['country','legalName','phone','listingName','city','address','latitude','longitude','manufacturer','model','chargingType','connectors','power','ports','priceKwh'],
    required_documents=ARRAY['identityFront','identityBack','ownershipProof','safety','parkingPhoto','chargerPhoto'],
    updated_at=now()
WHERE kind='host';

UPDATE public.partner_requirements
SET required_fields=ARRAY['country','businessName','representativeName','phone','stationName','city','address','latitude','longitude','chargers'],
    required_documents=ARRAY['identityFront','identityBack','authorization','businessRegistration','stationOwnership','safety','stationPhoto','chargerPhoto'],
    updated_at=now()
WHERE kind='station';

-- Bootstrap the published policy if the separate policy migration was missed.
UPDATE public.partner_requirements
SET policy_version='2026-11-28-v1',
    policies=jsonb_build_object(
      'terms','/partner-policy/2026-11-28-v1#terms',
      'privacy','/partner-policy/2026-11-28-v1#privacy',
      'safety','/partner-policy/2026-11-28-v1#safety',
      'commission','/partner-policy/2026-11-28-v1#commission',
      'cancellation','/partner-policy/2026-11-28-v1#cancellation'
    ),
    updated_at=now()
WHERE kind IN ('host','station') AND policy_version='unconfigured';

COMMIT;
