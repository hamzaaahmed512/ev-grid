"""Marketplace and service-provider backend tests.

Runs against an isolated in-memory SQLite database. No live Supabase project is
contacted and no production data is modified.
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
from app.models.marketplace import MarketplaceCategory
from app.models.service_marketplace import ServiceCategory
from app.models.user import User
from app.models.user_role import UserRole

_UNSET = object()


class MarketplaceFoundationTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()

        self.uid_a = str(uuid4())
        self.uid_b = str(uuid4())
        self.uid_p = str(uuid4())
        self.uid_q = str(uuid4())
        self.uid_admin = str(uuid4())

        self.seller = User(
            id=10,
            name="Seller A",
            email="seller@example.test",
            password_hash="unused",
            supabase_uid=self.uid_a,
        )
        self.buyer = User(
            id=20,
            name="Buyer B",
            email="buyer@example.test",
            password_hash="unused",
            supabase_uid=self.uid_b,
        )
        self.provider_user = User(
            id=30,
            name="Provider P",
            email="provider@example.test",
            password_hash="unused",
            supabase_uid=self.uid_p,
        )
        self.other_provider = User(
            id=40,
            name="Provider Q",
            email="provider-q@example.test",
            password_hash="unused",
            supabase_uid=self.uid_q,
        )
        self.admin = User(
            id=50,
            name="Admin",
            email="admin@example.test",
            password_hash="unused",
            supabase_uid=self.uid_admin,
        )
        self.db.add_all(
            [
                self.seller,
                self.buyer,
                self.provider_user,
                self.other_provider,
                self.admin,
            ]
        )
        for account in (
            self.seller,
            self.buyer,
            self.provider_user,
            self.other_provider,
            self.admin,
        ):
            self.db.add(UserRole(user_id=account.supabase_uid, role="driver"))
        self.db.add(UserRole(user_id=self.uid_admin, role="admin"))

        self.vehicle_category = MarketplaceCategory(
            kind="vehicle",
            slug="electric-cars",
            name="Electric Cars",
            sort_order=10,
            is_active=True,
        )
        self.part_category = MarketplaceCategory(
            kind="part",
            slug="batteries",
            name="Batteries",
            sort_order=10,
            is_active=True,
        )
        self.battery_service = ServiceCategory(
            slug="battery-repair",
            name="Battery Repair",
            sort_order=10,
            is_active=True,
        )
        self.diagnostics_service = ServiceCategory(
            slug="diagnostics",
            name="Diagnostics",
            sort_order=20,
            is_active=True,
        )
        self.db.add_all(
            [
                self.vehicle_category,
                self.part_category,
                self.battery_service,
                self.diagnostics_service,
            ]
        )
        self.db.commit()

        self.current_user = self.seller
        self.optional_user = self.seller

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

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------
    def act_as(self, user, public_user=_UNSET):
        self.current_user = user
        self.optional_user = user if public_user is _UNSET else public_user

    def create_profile(self, user=None, name="Seller A"):
        self.act_as(user or self.seller)
        response = self.client.put(
            "/marketplace/profiles/me",
            json={"display_name": name, "city": "Lahore"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def create_listing(self, user=None, listing_type="vehicle"):
        profile_user = user or self.seller
        self.create_profile(profile_user, name=profile_user.name)
        category = (
            self.vehicle_category
            if listing_type == "vehicle"
            else self.part_category
        )
        payload = {
            "listing_type": listing_type,
            "category_id": category.id,
            "title": "Nissan Leaf 2021 with healthy battery",
            "description": "Well maintained electric car with a healthy battery pack.",
            "price": 4500000,
            "condition": "USED",
            "brand": "Nissan",
            "model": "Leaf",
            "city": "Lahore",
            "area": "Gulberg",
            "latitude": 31.5204,
            "longitude": 74.3587,
        }
        if listing_type == "vehicle":
            payload["vehicle_spec"] = {
                "model_year": 2021,
                "battery_capacity_kwh": 40,
                "range_km": 270,
                "mileage_km": 32000,
                "battery_health_percent": 92,
                "charging_type": "CCS2",
            }
        else:
            payload["part_spec"] = {
                "part_number": "BAT-40",
                "quantity": 1,
                "warranty_months": 6,
            }
        response = self.client.post("/marketplace/listings", json=payload)
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def create_custom_listing(self, *, listing_type="vehicle", category=None, user=None, **overrides):
        account = user or self.seller
        self.create_profile(account, name=account.name)
        category = category or (
            self.vehicle_category if listing_type == "vehicle" else self.part_category
        )
        payload = {
            "listing_type": listing_type,
            "category_id": category.id,
            "title": "Nissan Leaf 2021 with healthy battery",
            "description": "Well maintained electric car with a healthy battery pack.",
            "price": 4500000,
            "condition": "USED",
            "brand": "Nissan",
            "model": "Leaf",
            "city": "Lahore",
            "area": "Gulberg",
            "latitude": 31.5204,
            "longitude": 74.3587,
        }
        if listing_type == "vehicle":
            payload["vehicle_spec"] = {
                "model_year": 2021,
                "battery_capacity_kwh": 40,
                "range_km": 270,
                "mileage_km": 32000,
                "battery_health_percent": 92,
                "charging_type": "CCS2",
            }
        else:
            payload["part_spec"] = {
                "part_number": "BAT-40",
                "quantity": 1,
                "warranty_months": 6,
            }
        payload.update(overrides)
        return self.client.post("/marketplace/listings", json=payload)

    def create_ready_listing(self, **overrides):
        response = self.create_custom_listing(**overrides)
        self.assertEqual(response.status_code, 201, response.text)
        listing = response.json()
        image = self.add_image(listing["id"])
        self.assertEqual(image.status_code, 201, image.text)
        published = self.publish_listing(listing["id"])
        self.assertEqual(published.status_code, 200, published.text)
        return published.json()

    def add_image(self, listing_id, user=None, path=None, mime_type="image/jpeg"):
        account = user or self.seller
        self.act_as(account)
        response = self.client.post(
            f"/marketplace/listings/{listing_id}/images",
            json={
                "storage_path": path
                or f"{account.supabase_uid}/{listing_id}/front.jpg",
                "mime_type": mime_type,
                "size_bytes": 204800,
                "width": 1280,
                "height": 720,
                "is_primary": True,
            },
        )
        return response

    def publish_listing(self, listing_id, user=None):
        self.act_as(user or self.seller)
        return self.client.post(f"/marketplace/listings/{listing_id}/publish")

    def create_provider(self, user=None, name="Provider P"):
        account = user or self.provider_user
        self.act_as(account)
        response = self.client.put(
            "/services/providers/me",
            json={
                "display_name": name,
                "business_name": f"{name} EV Services",
                "bio": "Certified EV battery and diagnostics workshop.",
                "city": "Lahore",
                "area": "DHA",
                "contact_phone": "+92 300 1234567",
                "years_experience": 6,
                "specialization_ids": [self.battery_service.id],
                "areas": [
                    {
                        "city": "Lahore",
                        "area": "DHA",
                        "radius_km": 25,
                        "is_primary": True,
                    }
                ],
            },
        )
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    # ------------------------------------------------------------------
    # Public reference data
    # ------------------------------------------------------------------
    def test_public_categories_are_available_without_login(self):
        self.act_as(self.seller, public_user=None)
        response = self.client.get("/marketplace/categories")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            {item["slug"] for item in response.json()},
            {"electric-cars", "batteries"},
        )

        response = self.client.get("/services/categories")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            {item["slug"] for item in response.json()},
            {"battery-repair", "diagnostics"},
        )

    # ------------------------------------------------------------------
    # Marketplace listing lifecycle
    # ------------------------------------------------------------------
    def test_profile_and_listing_lifecycle(self):
        profile = self.create_profile()
        self.assertEqual(profile["user_id"], self.seller.id)

        listing = self.create_listing()
        self.assertEqual(listing["status"], "DRAFT")
        self.assertEqual(listing["vehicle_spec"]["battery_health_percent"], 92)

        image_response = self.add_image(listing["id"])
        self.assertEqual(image_response.status_code, 201, image_response.text)
        self.assertTrue(image_response.json()["is_primary"])

        published = self.publish_listing(listing["id"])
        self.assertEqual(published.status_code, 200, published.text)
        self.assertEqual(published.json()["status"], "ACTIVE")

        self.act_as(self.seller, public_user=None)
        detail = self.client.get(f"/marketplace/listings/{listing['id']}")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["title"], listing["title"])

        browse = self.client.get("/marketplace/listings")
        self.assertEqual(browse.status_code, 200)
        self.assertEqual(browse.json()["total"], 1)

        self.act_as(self.seller)
        update = self.client.patch(
            f"/marketplace/listings/{listing['id']}",
            json={"price": 4250000},
        )
        self.assertEqual(update.status_code, 200, update.text)
        self.assertEqual(update.json()["price"], 4250000)

        mine = self.client.get("/marketplace/listings/mine")
        self.assertEqual(mine.status_code, 200)
        self.assertEqual(len(mine.json()), 1)

    def test_listing_ownership_is_enforced(self):
        listing = self.create_listing()
        self.act_as(self.buyer)
        patch = self.client.patch(
            f"/marketplace/listings/{listing['id']}",
            json={"price": 1},
        )
        self.assertEqual(patch.status_code, 403)

        delete = self.client.delete(f"/marketplace/listings/{listing['id']}")
        self.assertEqual(delete.status_code, 403)

        self.act_as(self.seller)
        self.add_image(listing["id"])
        self.act_as(self.buyer)
        publish = self.client.post(f"/marketplace/listings/{listing['id']}/publish")
        self.assertEqual(publish.status_code, 403)

    def test_draft_listing_is_private_until_published(self):
        listing = self.create_listing()
        self.act_as(self.seller, public_user=None)
        detail = self.client.get(f"/marketplace/listings/{listing['id']}")
        self.assertEqual(detail.status_code, 404)
        browse = self.client.get("/marketplace/listings")
        self.assertEqual(browse.json()["total"], 0)

        self.act_as(self.seller)
        self.add_image(listing["id"])
        self.publish_listing(listing["id"])
        self.act_as(self.seller, public_user=None)
        detail = self.client.get(f"/marketplace/listings/{listing['id']}")
        self.assertEqual(detail.status_code, 200)

    def test_image_paths_are_scoped_to_the_uploader(self):
        listing = self.create_listing()
        wrong = self.add_image(
            listing["id"],
            path=f"{self.uid_b}/{listing['id']}/stolen.jpg",
        )
        self.assertEqual(wrong.status_code, 400)
        right = self.add_image(listing["id"])
        self.assertEqual(right.status_code, 201)

    def test_publish_requires_a_photograph(self):
        listing = self.create_listing()
        response = self.publish_listing(listing["id"])
        self.assertEqual(response.status_code, 400)

    # ------------------------------------------------------------------
    # Favorites and inquiries
    # ------------------------------------------------------------------
    def test_favorites_and_inquiries(self):
        listing = self.create_listing()
        self.add_image(listing["id"])
        self.publish_listing(listing["id"])

        self.act_as(self.seller)
        own_favorite = self.client.post(
            f"/marketplace/listings/{listing['id']}/favorite"
        )
        self.assertEqual(own_favorite.status_code, 400)

        self.act_as(self.buyer)
        favorite = self.client.post(
            f"/marketplace/listings/{listing['id']}/favorite"
        )
        self.assertEqual(favorite.status_code, 201, favorite.text)
        duplicate = self.client.post(
            f"/marketplace/listings/{listing['id']}/favorite"
        )
        self.assertEqual(duplicate.status_code, 409)

        favorites = self.client.get("/marketplace/favorites")
        self.assertEqual(favorites.status_code, 200)
        self.assertEqual(len(favorites.json()), 1)
        self.assertEqual(
            favorites.json()[0]["listing"]["title"],
            listing["title"],
        )

        inquiry = self.client.post(
            f"/marketplace/listings/{listing['id']}/inquiries",
            json={
                "message": "Is the battery health report available?",
                "contact_phone": "+92 300 0000000",
            },
        )
        self.assertEqual(inquiry.status_code, 201, inquiry.text)
        inquiry_id = inquiry.json()["id"]

        duplicate_inquiry = self.client.post(
            f"/marketplace/listings/{listing['id']}/inquiries",
            json={"message": "Sending the same question twice."},
        )
        self.assertEqual(duplicate_inquiry.status_code, 409)

        self.act_as(self.seller)
        inbox = self.client.get("/marketplace/inquiries")
        self.assertEqual(inbox.status_code, 200)
        self.assertEqual(len(inbox.json()), 1)
        self.assertEqual(inbox.json()[0]["listing_title"], listing["title"])

        reply = self.client.post(
            f"/marketplace/inquiries/{inquiry_id}/reply",
            json={"seller_reply": "Yes, the full report is available."},
        )
        self.assertEqual(reply.status_code, 200, reply.text)
        self.assertEqual(reply.json()["status"], "REPLIED")

        self.act_as(self.buyer)
        forbidden_reply = self.client.post(
            f"/marketplace/inquiries/{inquiry_id}/reply",
            json={"seller_reply": "Buyer cannot reply as seller."},
        )
        self.assertEqual(forbidden_reply.status_code, 403)

        close = self.client.patch(
            f"/marketplace/inquiries/{inquiry_id}/status",
            json={"status": "CLOSED"},
        )
        self.assertEqual(close.status_code, 200)
        self.assertEqual(close.json()["status"], "CLOSED")

    # ------------------------------------------------------------------
    # Service providers
    # ------------------------------------------------------------------
    def test_service_provider_profile_and_verification(self):
        provider = self.create_provider()
        self.assertEqual(len(provider["specializations"]), 1)
        self.assertEqual(len(provider["areas"]), 1)
        self.assertTrue(provider["areas"][0]["is_primary"])

        verification = self.client.put(
            "/services/providers/me/verification",
            json={
                "legal_name": "Provider P",
                "identity_document_path": (
                    f"{self.uid_p}/verification/identity.pdf"
                ),
                "business_document_path": (
                    f"{self.uid_p}/verification/registration.pdf"
                ),
            },
        )
        self.assertEqual(verification.status_code, 200, verification.text)
        self.assertEqual(verification.json()["status"], "DRAFT")

        submitted = self.client.post("/services/providers/me/verification/submit")
        self.assertEqual(submitted.status_code, 200, submitted.text)
        self.assertEqual(submitted.json()["status"], "PENDING")

        forbidden = self.client.get("/services/admin/verifications")
        self.assertEqual(forbidden.status_code, 403)

        self.act_as(self.admin)
        pending = self.client.get(
            "/services/admin/verifications",
            params={"status": "PENDING"},
        )
        self.assertEqual(pending.status_code, 200)
        self.assertEqual(len(pending.json()), 1)

        reviewed = self.client.post(
            f"/services/admin/verifications/{submitted.json()['id']}/review",
            json={"status": "APPROVED"},
        )
        self.assertEqual(reviewed.status_code, 200, reviewed.text)
        self.assertEqual(reviewed.json()["status"], "APPROVED")
        self.assertEqual(reviewed.json()["reviewed_by"], self.admin.id)

    def test_verification_requires_identity_document(self):
        self.create_provider()
        response = self.client.post("/services/providers/me/verification/submit")
        self.assertEqual(response.status_code, 400)

    def test_verification_rejects_another_users_document_path(self):
        self.create_provider()
        response = self.client.put(
            "/services/providers/me/verification",
            json={
                "identity_document_path": (
                    f"{self.uid_b}/verification/identity.pdf"
                )
            },
        )
        self.assertEqual(response.status_code, 400)

    # ------------------------------------------------------------------
    # Service listings
    # ------------------------------------------------------------------
    def test_service_listing_lifecycle_and_ownership(self):
        provider = self.create_provider()
        response = self.client.post(
            "/services/listings",
            json={
                "category_id": self.battery_service.id,
                "title": "EV battery health inspection",
                "description": "Full battery diagnostics with a written health report.",
                "pricing_type": "FIXED",
                "price": 7500,
                "duration_minutes": 90,
                "is_mobile": True,
                "city": "Lahore",
                "area": "DHA",
            },
        )
        self.assertEqual(response.status_code, 201, response.text)
        listing = response.json()
        self.assertEqual(listing["status"], "DRAFT")

        # Unapproved provider cannot publish public services
        blocked = self.client.post(f"/services/listings/{listing['id']}/publish")
        self.assertEqual(blocked.status_code, 403)

        self.act_as(self.admin)
        approved = self.client.post(
            f"/services/admin/providers/{provider['id']}/review",
            json={"status": "APPROVED"},
        )
        self.assertEqual(approved.status_code, 200, approved.text)

        self.act_as(self.provider_user)
        published = self.client.post(f"/services/listings/{listing['id']}/publish")
        self.assertEqual(published.status_code, 200, published.text)
        self.assertEqual(published.json()["status"], "ACTIVE")

        self.act_as(self.provider_user, public_user=None)
        browse = self.client.get("/services/listings")
        self.assertEqual(browse.status_code, 200)
        self.assertEqual(browse.json()["total"], 1)

        self.create_provider(self.other_provider, name="Provider Q")
        self.act_as(self.other_provider)
        patch = self.client.patch(
            f"/services/listings/{listing['id']}",
            json={"price": 1},
        )
        self.assertEqual(patch.status_code, 403)

    def test_service_listing_price_is_required_unless_quote(self):
        self.create_provider()
        response = self.client.post(
            "/services/listings",
            json={
                "category_id": self.battery_service.id,
                "title": "EV battery health inspection",
                "description": "Full battery diagnostics with a written health report.",
                "pricing_type": "FIXED",
                "city": "Lahore",
            },
        )
        self.assertEqual(response.status_code, 422)

        quote = self.client.post(
            "/services/listings",
            json={
                "category_id": self.battery_service.id,
                "title": "Custom EV conversion consultation",
                "description": "On-site assessment and a tailored conversion quote.",
                "pricing_type": "QUOTE",
                "city": "Lahore",
            },
        )
        self.assertEqual(quote.status_code, 201, quote.text)
        self.assertIsNone(quote.json()["price"])

    def test_service_provider_profile_can_be_discovered(self):
        provider = self.create_provider()
        self.act_as(self.provider_user, public_user=None)
        browse = self.client.get(
            "/services/providers",
            params={"category_id": self.battery_service.id},
        )
        self.assertEqual(browse.status_code, 200)
        self.assertEqual(len(browse.json()), 1)
        self.assertEqual(browse.json()[0]["id"], provider["id"])

        detail = self.client.get(f"/services/providers/{provider['id']}")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["display_name"], "Provider P")


if __name__ == "__main__":
    unittest.main()
