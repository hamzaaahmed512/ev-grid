"""Comprehensive Milestone 2 tests for the EV vehicle and parts marketplace backend.

Covers categories & extensibility, listing lifecycle & ownership, category-specific
specifications, marketplace discovery/search/filtering/sorting/pagination, favorites,
inquiries & user privacy, Supabase Storage image validation/uploads, and OpenAPI docs.
"""

import unittest
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.dependencies import get_current_user, get_optional_current_user
from app.database import Base, get_db
from app.main import fastapi_app
from app.models.marketplace import MarketplaceCategory
from app.models.user import User
from app.models.user_role import UserRole

_UNSET = object()

VEHICLE_CATEGORIES = [
    ("electric-cars", "Electric Cars", 10),
    ("electric-motorcycles", "Electric Motorcycles", 20),
    ("electric-scooters", "Electric Scooters", 30),
    ("electric-bicycles", "Electric Bicycles", 40),
    ("electric-three-wheelers", "Electric Three-Wheelers", 50),
    ("other-evs", "Other EVs", 60),
]

PART_CATEGORIES = [
    ("batteries", "Batteries", 10),
    ("bms", "BMS", 20),
    ("motors", "Motors", 30),
    ("controllers", "Controllers", 40),
    ("chargers", "Chargers", 50),
    ("charging-cables", "Charging Cables", 60),
    ("inverters", "Inverters", 70),
    ("converters", "Converters", 80),
    ("spare-parts", "Spare Parts", 90),
    ("accessories", "Accessories", 100),
]

# Minimal valid file signatures for image upload testing
VALID_JPEG_BYTES = b"\xff\xd8\xff\xe0" + b"\x00" * 64
VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
VALID_WEBP_BYTES = b"RIFF\x24\x00\x00\x00WEBP" + b"\x00" * 64


class MarketplaceBackendTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()

        self.uid_seller = str(uuid4())
        self.uid_buyer = str(uuid4())
        self.uid_outsider = str(uuid4())
        self.uid_admin = str(uuid4())

        self.seller = User(
            id=10,
            name="Seller A",
            email="seller@example.test",
            password_hash="secret-hash-seller",
            supabase_uid=self.uid_seller,
        )
        self.buyer = User(
            id=20,
            name="Buyer B",
            email="buyer@example.test",
            password_hash="secret-hash-buyer",
            supabase_uid=self.uid_buyer,
        )
        self.outsider = User(
            id=30,
            name="Outsider C",
            email="outsider@example.test",
            password_hash="secret-hash-outsider",
            supabase_uid=self.uid_outsider,
        )
        self.admin = User(
            id=40,
            name="Admin",
            email="admin@example.test",
            password_hash="secret-hash-admin",
            supabase_uid=self.uid_admin,
        )
        self.db.add_all([self.seller, self.buyer, self.outsider, self.admin])
        for user in (self.seller, self.buyer, self.outsider, self.admin):
            self.db.add(UserRole(user_id=user.supabase_uid, role="driver"))
        self.db.add(UserRole(user_id=self.uid_admin, role="admin"))

        self.categories: dict[tuple[str, str], MarketplaceCategory] = {}
        for slug, name, order in VEHICLE_CATEGORIES:
            cat = MarketplaceCategory(
                kind="vehicle",
                slug=slug,
                name=name,
                sort_order=order,
                is_active=True,
            )
            self.db.add(cat)
            self.categories[("vehicle", slug)] = cat
        for slug, name, order in PART_CATEGORIES:
            cat = MarketplaceCategory(
                kind="part",
                slug=slug,
                name=name,
                sort_order=order,
                is_active=True,
            )
            self.db.add(cat)
            self.categories[("part", slug)] = cat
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

    def act_as(self, user, public_user=_UNSET):
        self.current_user = user
        self.optional_user = user if public_user is _UNSET else public_user

    def ensure_profile(self, user=None, display_name=None):
        account = user or self.seller
        self.act_as(account)
        res = self.client.put(
            "/marketplace/profiles/me",
            json={"display_name": display_name or account.name, "city": "Lahore"},
        )
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()

    def add_image(self, listing_id, user=None, filename="front.jpg", mime_type="image/jpeg", is_primary=True, sort_order=0):
        account = user or self.seller
        self.act_as(account)
        return self.client.post(
            f"/marketplace/listings/{listing_id}/images",
            json={
                "storage_path": f"{account.supabase_uid}/{listing_id}/{filename}",
                "mime_type": mime_type,
                "size_bytes": 150000,
                "width": 1280,
                "height": 720,
                "sort_order": sort_order,
                "is_primary": is_primary,
            },
        )

    def create_and_publish(self, payload: dict, user=None):
        account = user or self.seller
        self.ensure_profile(account)
        create_res = self.client.post("/marketplace/listings", json=payload)
        self.assertEqual(create_res.status_code, 201, create_res.text)
        listing = create_res.json()
        img_res = self.add_image(listing["id"], user=account)
        self.assertEqual(img_res.status_code, 201, img_res.text)
        pub_res = self.client.post(f"/marketplace/listings/{listing['id']}/activate")
        self.assertEqual(pub_res.status_code, 200, pub_res.text)
        return pub_res.json()

    # ------------------------------------------------------------------
    # 1. Categories & Extensibility
    # ------------------------------------------------------------------
    def test_all_16_categories_and_extensibility(self):
        self.act_as(self.seller, public_user=None)
        res = self.client.get("/marketplace/categories")
        self.assertEqual(res.status_code, 200)
        items = res.json()
        self.assertEqual(len(items), 16)
        self.assertEqual(
            {i["slug"] for i in items if i["kind"] == "vehicle"},
            {slug for slug, _, _ in VEHICLE_CATEGORIES},
        )
        self.assertEqual(
            {i["slug"] for i in items if i["kind"] == "part"},
            {slug for slug, _, _ in PART_CATEGORIES},
        )

        # Non-admin cannot create or update categories
        self.act_as(self.seller)
        forbidden = self.client.post(
            "/marketplace/categories",
            json={"kind": "vehicle", "slug": "electric-vans", "name": "Electric Vans"},
        )
        self.assertEqual(forbidden.status_code, 403)

        # Admin can extend taxonomy with a subcategory under Electric Cars
        self.act_as(self.admin)
        cars_id = self.categories[("vehicle", "electric-cars")].id
        created = self.client.post(
            "/marketplace/categories",
            json={
                "parent_id": cars_id,
                "kind": "vehicle",
                "slug": "electric-sedans",
                "name": "Electric Sedans",
                "sort_order": 15,
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        sedan_cat = created.json()

        # Duplicate kind+slug rejected
        dup = self.client.post(
            "/marketplace/categories",
            json={"kind": "vehicle", "slug": "electric-sedans", "name": "Dup"},
        )
        self.assertEqual(dup.status_code, 409)

        # Subcategory inherits parent spec fields
        spec_fields = self.client.get(f"/marketplace/categories/{sedan_cat['id']}/spec-fields")
        self.assertEqual(spec_fields.status_code, 200)
        required_keys = {f["key"] for f in spec_fields.json()["fields"] if f["required"]}
        self.assertIn("charging_type", required_keys)
        self.assertIn("battery_health_percent", required_keys)

        # Subcategory listing is returned when filtering by parent category_id
        published = self.create_and_publish(
            {
                "listing_type": "vehicle",
                "category_id": sedan_cat["id"],
                "title": "BYD Seal Sedan 2025 Electric",
                "description": "Brand new electric sedan with long range LFP blade battery.",
                "price": 14500000,
                "condition": "NEW",
                "brand": "BYD",
                "model": "Seal",
                "city": "Lahore",
                "vehicle_spec": {
                    "model_year": 2025,
                    "battery_capacity_kwh": 82.5,
                    "range_km": 570,
                    "mileage_km": 0,
                    "battery_health_percent": 100,
                    "charging_type": "CCS2",
                },
            }
        )
        self.act_as(self.seller, public_user=None)
        browse_parent = self.client.get("/marketplace/listings", params={"category_id": cars_id})
        self.assertEqual(browse_parent.status_code, 200)
        self.assertEqual(browse_parent.json()["total"], 1)
        self.assertEqual(browse_parent.json()["items"][0]["id"], published["id"])

    # ------------------------------------------------------------------
    # 2. Category validation & Category-specific specs
    # ------------------------------------------------------------------
    def test_category_type_mismatch_and_spec_rules(self):
        self.ensure_profile(self.seller)
        car_cat = self.categories[("vehicle", "electric-cars")]
        moto_cat = self.categories[("vehicle", "electric-motorcycles")]
        scooter_cat = self.categories[("vehicle", "electric-scooters")]
        battery_cat = self.categories[("part", "batteries")]

        # Mismatched category kind rejected
        bad_kind = self.client.post(
            "/marketplace/listings",
            json={
                "listing_type": "vehicle",
                "category_id": battery_cat.id,
                "title": "Wrong category kind test",
                "description": "Testing category validation rejects mismatched kind.",
                "price": 100000,
                "condition": "NEW",
                "city": "Lahore",
            },
        )
        self.assertEqual(bad_kind.status_code, 400)

        # Vehicle listing with part_spec rejected
        bad_spec_type = self.client.post(
            "/marketplace/listings",
            json={
                "listing_type": "vehicle",
                "category_id": car_cat.id,
                "title": "Wrong spec block for vehicle",
                "description": "Testing vehicle listing rejects part_spec payload.",
                "price": 1000000,
                "condition": "USED",
                "city": "Lahore",
                "part_spec": {"compatibility": "Any", "quantity": 1},
            },
        )
        self.assertEqual(bad_spec_type.status_code, 422)

        oversized_battery = self.client.post(
            "/marketplace/listings",
            json={
                "listing_type": "vehicle",
                "category_id": car_cat.id,
                "title": "Vehicle with capacity entered in Wh",
                "description": "Check that capacity is rejected before a draft is saved.",
                "price": 1000000,
                "condition": "USED",
                "city": "Lahore",
                "vehicle_spec": {"battery_capacity_kwh": 50000},
            },
        )
        self.assertEqual(oversized_battery.status_code, 422)
        self.assertEqual(
            oversized_battery.json()["detail"][0]["loc"],
            ["body", "vehicle_spec", "battery_capacity_kwh"],
        )

        # Electric car requires all 6 car specs before publishing
        incomplete_car = self.client.post(
            "/marketplace/listings",
            json={
                "listing_type": "vehicle",
                "category_id": car_cat.id,
                "title": "Incomplete Car Draft Listing",
                "description": "Draft car missing battery health and charging type.",
                "price": 3200000,
                "condition": "USED",
                "city": "Lahore",
                "vehicle_spec": {
                    "model_year": 2020,
                    "battery_capacity_kwh": 40,
                    "range_km": 250,
                },
            },
        )
        self.assertEqual(incomplete_car.status_code, 201)
        car_id = incomplete_car.json()["id"]
        self.add_image(car_id)
        fail_pub = self.client.post(f"/marketplace/listings/{car_id}/publish")
        self.assertEqual(fail_pub.status_code, 400)
        self.assertIn("Mileage", fail_pub.json()["detail"])
        self.assertIn("Battery health", fail_pub.json()["detail"])
        self.assertIn("Charging type", fail_pub.json()["detail"])

        # Motorcycles & scooters require voltage, capacity, motor power, range, charging time
        # and do NOT require irrelevant car fields (mileage, battery health, charging type, model year)
        for slug, cat in (("electric-motorcycles", moto_cat), ("electric-scooters", scooter_cat)):
            published_two_wheeler = self.create_and_publish(
                {
                    "listing_type": "vehicle",
                    "category_id": cat.id,
                    "title": f"Yadea {slug} commuter EV",
                    "description": "Brand new electric two-wheeler with removable battery pack.",
                    "price": 285000,
                    "condition": "NEW",
                    "brand": "Yadea",
                    "city": "Karachi",
                    "vehicle_spec": {
                        "battery_voltage_v": 72,
                        "battery_capacity_kwh": 2.3,
                        "motor_power_kw": 2.0,
                        "range_km": 95,
                        "charging_time_hours": 5.5,
                    },
                }
            )
            self.assertEqual(published_two_wheeler["status"], "ACTIVE")

        # Missing charging_time_hours on scooter fails publish
        incomplete_scooter = self.client.post(
            "/marketplace/listings",
            json={
                "listing_type": "vehicle",
                "category_id": scooter_cat.id,
                "title": "Scooter missing charging time",
                "description": "Electric scooter missing required charging time spec.",
                "price": 210000,
                "condition": "NEW",
                "city": "Lahore",
                "vehicle_spec": {
                    "battery_voltage_v": 60,
                    "battery_capacity_kwh": 1.8,
                    "motor_power_kw": 1.5,
                    "range_km": 75,
                },
            },
        )
        self.assertEqual(incomplete_scooter.status_code, 201)
        self.add_image(incomplete_scooter.json()["id"])
        fail_scooter = self.client.post(f"/marketplace/listings/{incomplete_scooter.json()['id']}/publish")
        self.assertEqual(fail_scooter.status_code, 400)
        self.assertIn("Charging time", fail_scooter.json()["detail"])

        # Parts require brand, compatibility, condition, quantity — do NOT require part_number or vehicle fields
        no_brand_part = self.client.post(
            "/marketplace/listings",
            json={
                "listing_type": "part",
                "category_id": battery_cat.id,
                "title": "48V Lithium Battery Pack",
                "description": "High discharge LFP battery pack for electric scooters.",
                "price": 85000,
                "condition": "NEW",
                "city": "Lahore",
                "part_spec": {"compatibility": "48V EV Scooters", "quantity": 3},
            },
        )
        self.assertEqual(no_brand_part.status_code, 201)
        self.add_image(no_brand_part.json()["id"])
        fail_brand = self.client.post(f"/marketplace/listings/{no_brand_part.json()['id']}/publish")
        self.assertEqual(fail_brand.status_code, 400)
        self.assertIn("Brand", fail_brand.json()["detail"])

        # Adding brand allows publishing without part_number or warranty_months
        ok_part = self.client.patch(
            f"/marketplace/listings/{no_brand_part.json()['id']}",
            json={"brand": "CATL"},
        )
        self.assertEqual(ok_part.status_code, 200)
        pub_part = self.client.post(f"/marketplace/listings/{no_brand_part.json()['id']}/publish")
        self.assertEqual(pub_part.status_code, 200, pub_part.text)
        self.assertEqual(pub_part.json()["status"], "ACTIVE")

    # ------------------------------------------------------------------
    # 3. Listing lifecycle, ownership & unauthorized updates
    # ------------------------------------------------------------------
    def test_listing_lifecycle_ownership_and_unauthorized_updates(self):
        car_cat = self.categories[("vehicle", "electric-cars")]
        listing = self.create_and_publish(
            {
                "listing_type": "vehicle",
                "category_id": car_cat.id,
                "title": "MG ZS EV 2022 Exclusive",
                "description": "Clean MG ZS EV with complete dealership service history.",
                "price": 8900000,
                "condition": "USED",
                "brand": "MG",
                "model": "ZS EV",
                "city": "Islamabad",
                "area": "F-7",
                "vehicle_spec": {
                    "model_year": 2022,
                    "battery_capacity_kwh": 44.5,
                    "range_km": 263,
                    "mileage_km": 24000,
                    "battery_health_percent": 95,
                    "charging_type": "CCS2",
                },
            }
        )
        lid = listing["id"]

        # Public viewer increments views_count
        self.act_as(self.buyer, public_user=self.buyer)
        detail = self.client.get(f"/marketplace/listings/{lid}")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["views_count"], 1)

        # Outsider cannot update, pause, mark sold, archive, delete, or manage images
        self.act_as(self.outsider)
        self.assertEqual(self.client.patch(f"/marketplace/listings/{lid}", json={"price": 1}).status_code, 403)
        self.assertEqual(self.client.post(f"/marketplace/listings/{lid}/pause").status_code, 403)
        self.assertEqual(self.client.post(f"/marketplace/listings/{lid}/sold").status_code, 403)
        self.assertEqual(self.client.post(f"/marketplace/listings/{lid}/archive").status_code, 403)
        self.assertEqual(self.client.delete(f"/marketplace/listings/{lid}").status_code, 403)
        self.assertEqual(
            self.add_image(lid, user=self.outsider, filename="bad.jpg").status_code,
            403,
        )

        # Active listing cannot have required spec cleared during update
        self.act_as(self.seller)
        bad_patch = self.client.patch(
            f"/marketplace/listings/{lid}",
            json={"vehicle_spec": {"charging_type": None}},
        )
        self.assertEqual(bad_patch.status_code, 400)

        # Pause -> hidden from public browse -> re-activate -> mark sold -> archive
        paused = self.client.post(f"/marketplace/listings/{lid}/pause")
        self.assertEqual(paused.status_code, 200)
        self.assertEqual(paused.json()["status"], "PAUSED")

        self.act_as(self.buyer, public_user=None)
        self.assertEqual(self.client.get(f"/marketplace/listings/{lid}").status_code, 404)

        self.act_as(self.seller)
        reactivated = self.client.post(f"/marketplace/listings/{lid}/activate")
        self.assertEqual(reactivated.status_code, 200)
        self.assertEqual(reactivated.json()["status"], "ACTIVE")

        sold = self.client.post(f"/marketplace/listings/{lid}/sold")
        self.assertEqual(sold.status_code, 200)
        self.assertEqual(sold.json()["status"], "SOLD")
        self.assertIsNotNone(sold.json()["sold_at"])

        # Cannot pause a SOLD listing
        self.assertEqual(self.client.post(f"/marketplace/listings/{lid}/pause").status_code, 409)

        # Archive listing via /archive and confirm /listings/mine?status=ARCHIVED finds it
        archived = self.client.post(f"/marketplace/listings/{lid}/archive")
        self.assertEqual(archived.status_code, 200)
        self.assertEqual(archived.json()["status"], "ARCHIVED")

        mine_default = self.client.get("/marketplace/listings/mine")
        self.assertEqual(mine_default.status_code, 200)
        self.assertEqual(len(mine_default.json()), 0)

        mine_archived = self.client.get("/marketplace/listings/mine", params={"status": "ARCHIVED"})
        self.assertEqual(mine_archived.status_code, 200)
        self.assertEqual(len(mine_archived.json()), 1)
        self.assertEqual(mine_archived.json()[0]["id"], lid)

    # ------------------------------------------------------------------
    # 4. Marketplace discovery: search, filters, sorting, pagination
    # ------------------------------------------------------------------
    def test_discovery_search_filters_sorting_and_pagination(self):
        car_cat = self.categories[("vehicle", "electric-cars")]
        scooter_cat = self.categories[("vehicle", "electric-scooters")]
        charger_cat = self.categories[("part", "chargers")]

        l1 = self.create_and_publish(
            {
                "listing_type": "vehicle",
                "category_id": car_cat.id,
                "title": "Nissan Leaf 2020 Tekna Edition",
                "description": "Imported Nissan Leaf EV in Lahore Gulberg.",
                "price": 4200000,
                "condition": "USED",
                "brand": "Nissan",
                "model": "Leaf",
                "city": "Lahore",
                "area": "Gulberg",
                "vehicle_spec": {
                    "model_year": 2020,
                    "battery_capacity_kwh": 40,
                    "range_km": 260,
                    "mileage_km": 41000,
                    "battery_health_percent": 90,
                    "charging_type": "CHAdeMO",
                },
            }
        )
        l2 = self.create_and_publish(
            {
                "listing_type": "vehicle",
                "category_id": scooter_cat.id,
                "title": "Metro E8S Pro Electric Scooter",
                "description": "City commuter scooter available in Karachi Clifton.",
                "price": 240000,
                "condition": "NEW",
                "brand": "Metro",
                "model": "E8S",
                "city": "Karachi",
                "area": "Clifton",
                "vehicle_spec": {
                    "battery_voltage_v": 72,
                    "battery_capacity_kwh": 2.0,
                    "motor_power_kw": 2.0,
                    "range_km": 85,
                    "charging_time_hours": 5.0,
                },
            }
        )
        l3 = self.create_and_publish(
            {
                "listing_type": "part",
                "category_id": charger_cat.id,
                "title": "ABB Terra 7kW Type 2 Wallbox",
                "description": "Refurbished smart AC home charger for all Type 2 EVs.",
                "price": 145000,
                "condition": "REFURBISHED",
                "brand": "ABB",
                "model": "Terra AC",
                "city": "Lahore",
                "area": "DHA",
                "part_spec": {"compatibility": "Type 2 EVs", "quantity": 2},
            }
        )

        # Give l2 2 views and l3 1 view for views sorting
        self.act_as(self.buyer, public_user=None)
        self.client.get(f"/marketplace/listings/{l2['id']}")
        self.client.get(f"/marketplace/listings/{l2['id']}")
        self.client.get(f"/marketplace/listings/{l3['id']}")

        # Search query q
        search_res = self.client.get("/marketplace/listings", params={"q": "Leaf"})
        self.assertEqual(search_res.status_code, 200)
        self.assertEqual(search_res.json()["total"], 1)
        self.assertEqual(search_res.json()["items"][0]["id"], l1["id"])

        # Location filter matches city or area
        loc_res = self.client.get("/marketplace/listings", params={"location": "DHA"})
        self.assertEqual(loc_res.json()["total"], 1)
        self.assertEqual(loc_res.json()["items"][0]["id"], l3["id"])

        # Category slug filter
        slug_res = self.client.get("/marketplace/listings", params={"category_slug": "chargers"})
        self.assertEqual(slug_res.json()["total"], 1)
        self.assertEqual(slug_res.json()["items"][0]["id"], l3["id"])

        # Condition & Brand filters
        cond_res = self.client.get("/marketplace/listings", params={"condition": "NEW"})
        self.assertEqual(cond_res.json()["total"], 1)
        self.assertEqual(cond_res.json()["items"][0]["id"], l2["id"])

        brand_res = self.client.get("/marketplace/listings", params={"brand": "abb"})
        self.assertEqual(brand_res.json()["total"], 1)
        self.assertEqual(brand_res.json()["items"][0]["id"], l3["id"])

        # Price range filtering + invalid range guard
        price_res = self.client.get(
            "/marketplace/listings",
            params={"min_price": 150000, "max_price": 300000},
        )
        self.assertEqual(price_res.json()["total"], 1)
        self.assertEqual(price_res.json()["items"][0]["id"], l2["id"])

        bad_range = self.client.get(
            "/marketplace/listings",
            params={"min_price": 500000, "max_price": 100000},
        )
        self.assertEqual(bad_range.status_code, 400)

        # Sorting: price_asc, price_desc, views
        asc = self.client.get("/marketplace/listings", params={"sort": "price_asc"}).json()
        self.assertEqual([i["id"] for i in asc["items"]], [l3["id"], l2["id"], l1["id"]])

        desc = self.client.get("/marketplace/listings", params={"sort": "price_desc"}).json()
        self.assertEqual([i["id"] for i in desc["items"]], [l1["id"], l2["id"], l3["id"]])

        views = self.client.get("/marketplace/listings", params={"sort": "views"}).json()
        self.assertEqual([i["id"] for i in views["items"]], [l2["id"], l3["id"], l1["id"]])

        # Pagination
        p1 = self.client.get(
            "/marketplace/listings",
            params={"sort": "price_asc", "page": 1, "page_size": 2},
        ).json()
        p2 = self.client.get(
            "/marketplace/listings",
            params={"sort": "price_asc", "page": 2, "page_size": 2},
        ).json()
        self.assertEqual(p1["total"], 3)
        self.assertEqual(p1["pages"], 2)
        self.assertEqual([i["id"] for i in p1["items"]], [l3["id"], l2["id"]])
        self.assertEqual([i["id"] for i in p2["items"]], [l1["id"]])

    # ------------------------------------------------------------------
    # 5. Favorites & Inquiries ownership + user info protection
    # ------------------------------------------------------------------
    def test_favorites_inquiries_and_privacy(self):
        part_cat = self.categories[("part", "chargers")]
        listing = self.create_and_publish(
            {
                "listing_type": "part",
                "category_id": part_cat.id,
                "title": "Portable 3.5kW EV Charger",
                "description": "Brand new portable charger with Schuko plug.",
                "price": 45000,
                "condition": "NEW",
                "brand": "Feyree",
                "city": "Lahore",
                "part_spec": {"compatibility": "All Type 2 EVs", "quantity": 4},
            }
        )
        lid = listing["id"]

        # Buyer favorites & removes favorite
        self.act_as(self.buyer)
        fav = self.client.post(f"/marketplace/listings/{lid}/favorite")
        self.assertEqual(fav.status_code, 201)
        self.assertEqual(len(self.client.get("/marketplace/favorites").json()), 1)
        self.assertEqual(self.client.delete(f"/marketplace/listings/{lid}/favorite").status_code, 204)
        self.assertEqual(self.client.delete(f"/marketplace/listings/{lid}/favorite").status_code, 404)

        # Buyer creates inquiry
        inq = self.client.post(
            f"/marketplace/listings/{lid}/inquiries",
            json={"message": "Does this include a carrying bag?", "contact_phone": "+92 300 1112233"},
        )
        self.assertEqual(inq.status_code, 201, inq.text)
        inq_id = inq.json()["id"]

        # Privacy: no email, password_hash, or supabase_uid exposed in inquiry, listing, or profile
        for payload in (inq.json(), listing, self.client.get(f"/marketplace/profiles/{self.seller.id}").json()):
            serialized = str(payload)
            self.assertNotIn(self.seller.email, serialized)
            self.assertNotIn(self.buyer.email, serialized)
            self.assertNotIn("secret-hash", serialized)
            self.assertNotIn(self.uid_seller, serialized) if "images" not in payload else None
            self.assertNotIn("supabase_uid", serialized)

        # Dedicated buyer sent & seller received endpoints
        sent = self.client.get("/marketplace/inquiries/sent")
        self.assertEqual(sent.status_code, 200)
        self.assertEqual(len(sent.json()), 1)
        self.assertEqual(sent.json()[0]["id"], inq_id)

        self.act_as(self.seller)
        received = self.client.get("/marketplace/inquiries/received")
        self.assertEqual(received.status_code, 200)
        self.assertEqual(len(received.json()), 1)
        self.assertEqual(received.json()[0]["id"], inq_id)

        # Outsider cannot read, reply, or update inquiry status (404 hides existence)
        self.act_as(self.outsider)
        self.assertEqual(self.client.get("/marketplace/inquiries/received").json(), [])
        self.assertEqual(self.client.get("/marketplace/inquiries/sent").json(), [])
        self.assertEqual(self.client.get(f"/marketplace/inquiries/{inq_id}").status_code, 404)
        self.assertEqual(
            self.client.post(f"/marketplace/inquiries/{inq_id}/reply", json={"seller_reply": "Hi"}).status_code,
            404,
        )
        self.assertEqual(
            self.client.patch(f"/marketplace/inquiries/{inq_id}/status", json={"status": "CLOSED"}).status_code,
            404,
        )

        # Buyer cannot mark inquiry SPAM or READ, can only CLOSE
        self.act_as(self.buyer)
        self.assertEqual(
            self.client.patch(f"/marketplace/inquiries/{inq_id}/status", json={"status": "SPAM"}).status_code,
            403,
        )

        # Seller replies and updates status
        self.act_as(self.seller)
        reply = self.client.post(
            f"/marketplace/inquiries/{inq_id}/reply",
            json={"seller_reply": "Yes, a hard carrying case is included."},
        )
        self.assertEqual(reply.status_code, 200)
        self.assertEqual(reply.json()["status"], "REPLIED")

        # Own listing cannot be reported; buyer can report once (duplicate -> 409)
        own_report = self.client.post(
            f"/marketplace/listings/{lid}/report",
            json={"reason": "Testing own report guard"},
        )
        self.assertEqual(own_report.status_code, 400)

        self.act_as(self.buyer)
        rep = self.client.post(
            f"/marketplace/listings/{lid}/report",
            json={"reason": "Misleading specification", "details": "Power rating mismatch"},
        )
        self.assertEqual(rep.status_code, 201, rep.text)
        self.assertEqual(rep.json()["status"], "REPORTED")

        dup_rep = self.client.post(
            f"/marketplace/listings/{lid}/report",
            json={"reason": "Duplicate report"},
        )
        self.assertEqual(dup_rep.status_code, 409)

    # ------------------------------------------------------------------
    # 6. Image validation & Supabase Storage upload/delete integration
    # ------------------------------------------------------------------
    def test_image_validation_and_supabase_storage_upload(self):
        with self.engine.begin() as connection:
            connection.execute(text(
                "CREATE UNIQUE INDEX marketplace_listing_images_one_primary_idx "
                "ON marketplace_listing_images (listing_id) WHERE is_primary"
            ))
        self.ensure_profile(self.seller)
        car_cat = self.categories[("vehicle", "electric-cars")]
        res = self.client.post(
            "/marketplace/listings",
            json={
                "listing_type": "vehicle",
                "category_id": car_cat.id,
                "title": "Kia Niro EV 2021 Image Test",
                "description": "Testing image type, size, ownership and Supabase Storage upload.",
                "price": 7500000,
                "condition": "USED",
                "city": "Lahore",
            },
        )
        self.assertEqual(res.status_code, 201)
        lid = res.json()["id"]

        # Reject path traversal, MIME/extension mismatch, unsupported MIME, oversized image
        self.assertEqual(
            self.add_image(lid, filename="../escape.jpg", mime_type="image/jpeg").status_code,
            400,
        )
        self.assertEqual(
            self.add_image(lid, filename="photo.png", mime_type="image/jpeg").status_code,
            400,
        )
        bad_size = self.client.post(
            f"/marketplace/listings/{lid}/images",
            json={
                "storage_path": f"{self.uid_seller}/{lid}/huge.jpg",
                "mime_type": "image/jpeg",
                "size_bytes": 5_242_881,
            },
        )
        self.assertEqual(bad_size.status_code, 422)

        # Direct multipart upload rejects spoofed magic bytes
        spoofed = self.client.post(
            f"/marketplace/listings/{lid}/images/upload",
            files={"file": ("fake.jpg", b"%PDF-1.4 not a jpeg", "image/jpeg")},
        )
        self.assertEqual(spoofed.status_code, 400)

        # Direct multipart upload rejects > 5 MB file
        oversized = self.client.post(
            f"/marketplace/listings/{lid}/images/upload",
            files={"file": ("big.jpg", VALID_JPEG_BYTES + b"\x00" * 5_242_880, "image/jpeg")},
        )
        self.assertEqual(oversized.status_code, 400)

        # Direct multipart upload succeeds with mocked Supabase Storage upload
        with patch("app.routers.marketplace.upload_listing_image") as mock_upload, patch(
            "app.routers.marketplace.delete_listing_image"
        ) as mock_delete:
            uploaded_jpg = self.client.post(
                f"/marketplace/listings/{lid}/images/upload",
                files={"file": ("car.jpg", VALID_JPEG_BYTES, "image/jpeg")},
                data={"alt_text": "Front view", "is_primary": "true"},
            )
            self.assertEqual(uploaded_jpg.status_code, 201, uploaded_jpg.text)
            img1 = uploaded_jpg.json()
            self.assertTrue(img1["storage_path"].startswith(f"{self.uid_seller}/{lid}/"))
            self.assertTrue(img1["storage_path"].endswith(".jpg"))
            self.assertTrue(img1["is_primary"])
            mock_upload.assert_called_once()

            uploaded_png = self.client.post(
                f"/marketplace/listings/{lid}/images/upload",
                files={"file": ("interior.png", VALID_PNG_BYTES, "image/png")},
                data={"sort_order": "1"},
            )
            self.assertEqual(uploaded_png.status_code, 201, uploaded_png.text)
            img2 = uploaded_png.json()
            self.assertFalse(img2["is_primary"])

            replacement = self.client.post(
                f"/marketplace/listings/{lid}/images/upload",
                files={"file": ("rear.webp", VALID_WEBP_BYTES, "image/webp")},
                data={"sort_order": "2", "is_primary": "true"},
            )
            self.assertEqual(replacement.status_code, 201, replacement.text)
            img3 = replacement.json()
            images = self.client.get(f"/marketplace/listings/{lid}").json()["images"]
            self.assertEqual([image["id"] for image in images if image["is_primary"]], [img3["id"]])

            # Deleting the replacement promotes the first photo again.
            del_res = self.client.delete(f"/marketplace/listings/{lid}/images/{img3['id']}")
            self.assertEqual(del_res.status_code, 204)
            mock_delete.assert_called_once_with(img3["storage_path"])

            listing_after = self.client.get(f"/marketplace/listings/{lid}").json()
            self.assertEqual(len(listing_after["images"]), 2)
            self.assertEqual(
                [image["id"] for image in listing_after["images"] if image["is_primary"]],
                [img1["id"]],
            )

    # ------------------------------------------------------------------
    # 7. OpenAPI documentation coverage
    # ------------------------------------------------------------------
    def test_openapi_documents_all_marketplace_endpoints(self):
        schema = self.client.get("/openapi.json").json()
        paths = schema["paths"]
        expected_paths = [
            "/marketplace/categories",
            "/marketplace/categories/{category_id}",
            "/marketplace/categories/{category_id}/spec-fields",
            "/marketplace/listings",
            "/marketplace/listings/mine",
            "/marketplace/listings/{listing_id}",
            "/marketplace/listings/{listing_id}/activate",
            "/marketplace/listings/{listing_id}/publish",
            "/marketplace/listings/{listing_id}/pause",
            "/marketplace/listings/{listing_id}/sold",
            "/marketplace/listings/{listing_id}/archive",
            "/marketplace/listings/{listing_id}/images",
            "/marketplace/listings/{listing_id}/images/upload",
            "/marketplace/listings/{listing_id}/images/{image_id}",
            "/marketplace/listings/{listing_id}/images/{image_id}/primary",
            "/marketplace/favorites",
            "/marketplace/listings/{listing_id}/favorite",
            "/marketplace/inquiries",
            "/marketplace/inquiries/received",
            "/marketplace/inquiries/sent",
            "/marketplace/inquiries/{inquiry_id}",
            "/marketplace/listings/{listing_id}/inquiries",
            "/marketplace/listings/{listing_id}/report",
            "/marketplace/inquiries/{inquiry_id}/reply",
            "/marketplace/inquiries/{inquiry_id}/status",
        ]
        for path in expected_paths:
            self.assertIn(path, paths, f"Missing OpenAPI path: {path}")
            for method, operation in paths[path].items():
                self.assertTrue(operation.get("summary"), f"Missing summary for {method.upper()} {path}")


if __name__ == "__main__":
    unittest.main()
