"""Comprehensive Milestone 4 tests for the EV Services Marketplace backend.

Tests strictly EV-focused categories, provider registration (workshop & on-site),
non-EV/household rejection, verification workflows (PENDING/APPROVED/REJECTED/SUSPENDED),
service CRUD & lifecycle, discovery filtering, public profile privacy, and authorization.
"""

import unittest
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.dependencies import get_current_user, get_optional_current_user
from app.database import Base, get_db
from app.main import fastapi_app
from app.models.service_marketplace import ServiceCategory
from app.models.user import User
from app.models.user_role import UserRole

_UNSET = object()

CORE_EV_SERVICE_CATEGORIES = [
    ("ev-mechanics", "EV Mechanics", 1),
    ("ev-battery-specialists", "EV Battery Specialists", 2),
    ("ev-motor-specialists", "EV Motor Specialists", 3),
    ("ev-diagnostic-technicians", "EV Diagnostic Technicians", 4),
    ("ev-charging-specialists", "EV Charging Specialists", 5),
    ("ev-conversion-specialists", "EV Conversion Specialists", 6),
]


class EVServicesBackendTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()

        self.uid_p1 = str(uuid4())
        self.uid_p2 = str(uuid4())
        self.uid_driver = str(uuid4())
        self.uid_admin = str(uuid4())

        self.provider1 = User(
            id=101,
            name="Tech One",
            email="tech1@example.com",
            password_hash="secret-1",
            supabase_uid=self.uid_p1,
        )
        self.provider2 = User(
            id=102,
            name="Tech Two",
            email="tech2@example.com",
            password_hash="secret-2",
            supabase_uid=self.uid_p2,
        )
        self.driver = User(
            id=103,
            name="EV Driver",
            email="driver@example.com",
            password_hash="secret-3",
            supabase_uid=self.uid_driver,
        )
        self.admin = User(
            id=104,
            name="Platform Admin",
            email="admin@example.com",
            password_hash="secret-4",
            supabase_uid=self.uid_admin,
        )
        self.db.add_all([self.provider1, self.provider2, self.driver, self.admin])
        for u in (self.provider1, self.provider2, self.driver, self.admin):
            self.db.add(UserRole(user_id=u.supabase_uid, role="driver"))
        self.db.add(UserRole(user_id=self.uid_admin, role="admin"))

        self.categories: dict[str, ServiceCategory] = {}
        for slug, name, order in CORE_EV_SERVICE_CATEGORIES:
            cat = ServiceCategory(slug=slug, name=name, sort_order=order, is_active=True)
            self.db.add(cat)
            self.categories[slug] = cat
        self.db.commit()

        self.current_user = self.provider1
        self.optional_user = self.provider1

        def override_db():
            yield self.db

        def override_user():
            return self.current_user

        def override_optional_user():
            return self.optional_user

        fastapi_app.dependency_overrides[get_db] = override_db
        fastapi_app.dependency_overrides[get_current_user] = override_user
        fastapi_app.dependency_overrides[get_optional_current_user] = (
            override_optional_user
        )
        self.client = TestClient(fastapi_app)

    def tearDown(self):
        fastapi_app.dependency_overrides.clear()
        self.client.close()
        self.db.close()
        self.engine.dispose()

    def act_as(self, user, public_user=_UNSET):
        self.current_user = user
        self.optional_user = user if public_user is _UNSET else public_user

    def register_provider(self, user, uid, **overrides):
        self.act_as(user)
        payload = {
            "display_name": user.name,
            "business_name": f"{user.name} EV Lab",
            "bio": "High-voltage EV diagnostics, battery cell balancing, and inverter repair.",
            "profile_image_url": f"https://cdn.example.test/{uid}/avatar.jpg",
            "city": "Lahore",
            "area": "Gulberg",
            "contact_phone": "+92 300 9998887",
            "contact_email": user.email,
            "years_experience": 7,
            "skills": ["HV Battery Diagnostics", "CAN-Bus Telemetry", "LFP Pack Balancing"],
            "certifications": ["IMI Level 4 EV High Voltage", "SAE EV Safety"],
            "workshop_address": "Plot 12, Gulberg III, Lahore",
            "workshop_hours": "Mon-Sat 09:00-19:00",
            "offers_workshop": True,
            "offers_onsite": True,
            "portfolio_images": [f"{uid}/portfolio/bench.jpg"],
            "specialization_ids": [
                self.categories["ev-battery-specialists"].id,
                self.categories["ev-diagnostic-technicians"].id,
            ],
            "areas": [
                {"city": "Lahore", "area": "Gulberg", "radius_km": 25, "is_primary": True},
            ],
        }
        payload.update(overrides)
        return self.client.post("/services/providers/apply", json=payload)

    def approve_provider(self, provider_id: int):
        self.act_as(self.admin)
        res = self.client.post(
            f"/services/admin/providers/{provider_id}/review",
            json={"status": "APPROVED"},
        )
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()

    # ------------------------------------------------------------------
    # 1. Categories & Strict EV-only scope
    # ------------------------------------------------------------------
    def test_core_ev_categories_and_household_scope_rejection(self):
        self.act_as(self.driver, public_user=None)
        res = self.client.get("/services/categories")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(
            {c["slug"] for c in res.json()},
            {slug for slug, _, _ in CORE_EV_SERVICE_CATEGORIES},
        )

        # Reject plumbing / household electrician / construction services
        for bad_payload in (
            {"bio": "Plumbing and pipe leak repair for residential homes."},
            {"skills": ["Household Electrician", "Home Wiring"]},
            {"business_name": "General Home Repairs & Construction Services"},
        ):
            rejected = self.register_provider(self.provider1, self.uid_p1, **bad_payload)
            self.assertEqual(rejected.status_code, 400, rejected.text)

        # Reject delivery option with neither workshop nor on-site
        no_delivery = self.register_provider(
            self.provider1,
            self.uid_p1,
            offers_workshop=False,
            offers_onsite=False,
        )
        self.assertEqual(no_delivery.status_code, 422)

    # ------------------------------------------------------------------
    # 2. Provider registration, verification lifecycle & authorization
    # ------------------------------------------------------------------
    def test_provider_registration_verification_lifecycle_and_security(self):
        reg = self.register_provider(self.provider1, self.uid_p1)
        self.assertEqual(reg.status_code, 200, reg.text)
        provider = reg.json()
        self.assertEqual(provider["verification_status"], "UNVERIFIED")
        self.assertEqual(len(provider["skills"]), 3)
        self.assertEqual(len(provider["certifications"]), 2)
        self.assertTrue(provider["offers_workshop"])
        self.assertTrue(provider["offers_onsite"])

        # Submit verification documents
        ver = self.client.put(
            "/services/providers/me/verification",
            json={
                "legal_name": "Tech One EV Lab",
                "identity_document_path": f"{self.uid_p1}/verification/cnic.pdf",
                "certification_document_path": f"{self.uid_p1}/verification/imi4.pdf",
            },
        )
        self.assertEqual(ver.status_code, 200, ver.text)
        submitted = self.client.post("/services/providers/me/verification/submit")
        self.assertEqual(submitted.status_code, 200)
        self.assertEqual(submitted.json()["status"], "PENDING")
        ver_id = submitted.json()["id"]

        # Unapproved (PENDING) provider does NOT appear in verified directory
        self.act_as(self.driver, public_user=None)
        verified_dir = self.client.get("/services/providers/verified")
        self.assertEqual(verified_dir.status_code, 200)
        self.assertEqual(verified_dir.json()["total"], 0)

        # Non-admin cannot review verification
        self.act_as(self.driver)
        self.assertEqual(
            self.client.post(
                f"/services/admin/verifications/{ver_id}/review",
                json={"status": "APPROVED"},
            ).status_code,
            403,
        )

        # Admin rejects (must include reason), provider re-submits, admin approves
        self.act_as(self.admin)
        bad_reject = self.client.post(
            f"/services/admin/verifications/{ver_id}/review",
            json={"status": "REJECTED"},
        )
        self.assertEqual(bad_reject.status_code, 422)

        rejected = self.client.post(
            f"/services/admin/verifications/{ver_id}/review",
            json={"status": "REJECTED", "rejection_reason": "Blurry certificate scan"},
        )
        self.assertEqual(rejected.status_code, 200)
        self.assertEqual(rejected.json()["status"], "REJECTED")

        # Provider updates & resubmits -> admin approves
        self.act_as(self.provider1)
        self.client.put(
            "/services/providers/me/verification",
            json={"certification_document_path": f"{self.uid_p1}/verification/imi4-clear.pdf"},
        )
        self.client.post("/services/providers/me/verification/submit")
        self.approve_provider(provider["id"])

        # Now appears in verified directory
        self.act_as(self.driver, public_user=None)
        verified_dir = self.client.get("/services/providers/verified")
        self.assertEqual(verified_dir.json()["total"], 1)
        self.assertEqual(verified_dir.json()["items"][0]["verification_status"], "VERIFIED")

        # Private PII (contact_email, contact_phone, user_id) is hidden from public provider profile
        public_profile = self.client.get(f"/services/providers/{provider['id']}").json()
        self.assertNotIn("contact_email", public_profile)
        self.assertNotIn("contact_phone", public_profile)
        self.assertNotIn("user_id", public_profile)

    # ------------------------------------------------------------------
    # 3. Service management, pricing models, suspension & ownership
    # ------------------------------------------------------------------
    def test_service_management_pricing_models_and_suspension(self):
        p1 = self.register_provider(self.provider1, self.uid_p1).json()
        p2 = self.register_provider(self.provider2, self.uid_p2, city="Karachi").json()

        # Draft service with STARTING_FROM pricing model & EV-only validation
        self.act_as(self.provider1)
        bad_scope = self.client.post(
            "/services/listings",
            json={
                "category_id": self.categories["ev-mechanics"].id,
                "title": "Plumbing and pipe leak repair",
                "description": "General home repairs and kitchen plumbing service.",
                "pricing_type": "FIXED",
                "price": 5000,
                "city": "Lahore",
            },
        )
        self.assertEqual(bad_scope.status_code, 400)

        s1 = self.client.post(
            "/services/listings",
            json={
                "category_id": self.categories["ev-battery-specialists"].id,
                "title": "HV Battery Cell Balancing & SOH Report",
                "description": "Full high-voltage pack teardown, cell balancing, and thermal test.",
                "supported_ev_types": ["Electric Cars", "Electric Three-Wheelers"],
                "pricing_type": "STARTING_FROM",
                "price": 15000,
                "duration_minutes": 180,
                "offers_workshop": True,
                "offers_onsite": False,
                "images": [f"{self.uid_p1}/services/battery.jpg"],
                "city": "Lahore",
                "area": "Gulberg",
            },
        )
        self.assertEqual(s1.status_code, 201, s1.text)
        s1_id = s1.json()["id"]

        # QUOTE_REQUIRED does not require price
        s2 = self.client.post(
            "/services/listings",
            json={
                "category_id": self.categories["ev-conversion-specialists"].id,
                "title": "Custom EV Drivetrain Conversion Audit",
                "description": "Engineering assessment for converting classic vehicles to EV.",
                "supported_ev_types": ["Other EVs"],
                "pricing_type": "QUOTE_REQUIRED",
                "offers_workshop": True,
                "offers_onsite": True,
                "city": "Lahore",
            },
        )
        self.assertEqual(s2.status_code, 201, s2.text)
        self.assertIsNone(s2.json()["price"])

        # Unapproved provider cannot publish/activate service
        self.assertEqual(
            self.client.post(f"/services/listings/{s1_id}/activate").status_code,
            403,
        )

        # Approve provider1 -> activate succeeds
        self.approve_provider(p1["id"])
        self.act_as(self.provider1)
        activated = self.client.post(f"/services/listings/{s1_id}/activate")
        self.assertEqual(activated.status_code, 200, activated.text)
        self.assertEqual(activated.json()["status"], "ACTIVE")

        # Another provider cannot edit, deactivate, or archive s1
        self.act_as(self.provider2)
        self.assertEqual(
            self.client.patch(f"/services/listings/{s1_id}", json={"price": 1}).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(f"/services/listings/{s1_id}/deactivate").status_code,
            403,
        )
        self.assertEqual(
            self.client.delete(f"/services/listings/{s1_id}").status_code,
            403,
        )

        # Suspending provider1 immediately hides active services from public directory
        self.act_as(self.admin)
        suspended = self.client.post(
            f"/services/admin/providers/{p1['id']}/review",
            json={"status": "SUSPENDED", "rejection_reason": "Safety audit required"},
        )
        self.assertEqual(suspended.status_code, 200)

        self.act_as(self.driver, public_user=None)
        public_listings = self.client.get("/services/listings").json()
        self.assertEqual(public_listings["total"], 0)
        self.assertEqual(self.client.get(f"/services/listings/{s1_id}").status_code, 404)

        # Re-approve provider1, re-activate, then test deactivate + archive
        self.approve_provider(p1["id"])
        self.act_as(self.provider1)
        self.assertEqual(
            self.client.post(f"/services/listings/{s1_id}/activate").status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/services/listings/{s1_id}/deactivate").json()["status"],
            "PAUSED",
        )
        self.assertEqual(
            self.client.post(f"/services/listings/{s1_id}/archive").json()["status"],
            "ARCHIVED",
        )
        self.assertEqual(len(self.client.get("/services/listings/mine").json()), 1)  # only s2
        self.assertEqual(
            len(self.client.get("/services/listings/mine", params={"status": "ARCHIVED"}).json()),
            1,
        )

    # ------------------------------------------------------------------
    # 4. Professional discovery filters & provider-specific listings
    # ------------------------------------------------------------------
    def test_professional_discovery_filters_and_provider_listings(self):
        p1 = self.register_provider(
            self.provider1,
            self.uid_p1,
            city="Lahore",
            years_experience=8,
            offers_workshop=True,
            offers_onsite=False,
            skills=["Tesla CAN Diagnostics", "LFP Balancing"],
            specialization_ids=[self.categories["ev-diagnostic-technicians"].id],
        ).json()
        p2 = self.register_provider(
            self.provider2,
            self.uid_p2,
            city="Karachi",
            years_experience=3,
            offers_workshop=False,
            offers_onsite=True,
            skills=["Mobile EV Charging Rescue"],
            specialization_ids=[self.categories["ev-charging-specialists"].id],
        ).json()

        self.approve_provider(p1["id"])
        self.approve_provider(p2["id"])

        # Seed rating on p1 directly to verify min_rating filter
        from app.models.service_marketplace import ServiceProviderProfile

        self.db.query(ServiceProviderProfile).filter(ServiceProviderProfile.id == p1["id"]).update(
            {"average_rating": 4.8, "reviews_count": 12}
        )
        self.db.commit()

        # Create active service for p1
        self.act_as(self.provider1)
        s1 = self.client.post(
            "/services/listings",
            json={
                "category_id": self.categories["ev-diagnostic-technicians"].id,
                "title": "OBD Telemetry & Battery SOH Certificate",
                "description": "Comprehensive battery degradation and cell voltage audit.",
                "pricing_type": "FIXED",
                "price": 5500,
                "offers_workshop": True,
                "offers_onsite": False,
                "city": "Lahore",
            },
        ).json()
        self.client.post(f"/services/listings/{s1['id']}/activate")

        self.act_as(self.driver, public_user=None)

        # Search by skill keyword
        by_skill = self.client.get("/services/providers", params={"q": "Tesla CAN"}).json()
        self.assertEqual([p["id"] for p in by_skill], [p1["id"]])

        # Filter by specialization slug, city, experience, price, rating, delivery mode
        filtered = self.client.get(
            "/services/providers/verified",
            params={
                "category_slug": "ev-diagnostic-technicians",
                "city": "Lahore",
                "min_experience": 5,
                "min_price": 4000,
                "max_price": 8000,
                "min_rating": 4.5,
                "delivery_mode": "workshop",
            },
        ).json()
        self.assertEqual(filtered["total"], 1)
        self.assertEqual(filtered["items"][0]["id"], p1["id"])

        # Filter on-site only -> matches p2
        onsite = self.client.get(
            "/services/providers/verified",
            params={"delivery_mode": "onsite"},
        ).json()
        self.assertEqual(onsite["total"], 1)
        self.assertEqual(onsite["items"][0]["id"], p2["id"])

        # Provider-specific service listings endpoint
        p1_services = self.client.get(f"/services/providers/{p1['id']}/listings").json()
        self.assertEqual(p1_services["total"], 1)
        self.assertEqual(p1_services["items"][0]["id"], s1["id"])


if __name__ == "__main__":
    unittest.main()
