import unittest
from datetime import datetime, timezone
from uuid import uuid4
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.database import Base
from app.models.user import User
from app.models.user_role import UserRole
from app.core.dependencies import approved_roles, require_roles, get_current_user
from app.core.security import decode_supabase_token
from app.config import settings


class RoleFoundationTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite://')
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine)()
        self.uid = str(uuid4())
        self.user = User(name='Driver', email='driver@example.com', password_hash='unused', supabase_uid=self.uid, role='admin')
        self.db.add(self.user)
        self.db.add(UserRole(user_id=self.uid, role='driver'))
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_legacy_role_does_not_grant_admin(self):
        self.assertEqual(approved_roles(self.user, self.db), ['driver'])
        with self.assertRaises(HTTPException) as err:
            require_roles('admin')(self.user, self.db)
        self.assertEqual(err.exception.status_code, 403)

    def test_multiple_roles_and_revocation(self):
        grant = UserRole(user_id=self.uid, role='host')
        self.db.add(grant)
        self.db.commit()
        self.assertEqual(require_roles('host')(self.user, self.db), self.user)
        grant.revoked_at = datetime.now(timezone.utc)
        self.db.commit()
        with self.assertRaises(HTTPException):
            require_roles('host')(self.user, self.db)
        self.assertEqual(require_roles('driver')(self.user, self.db), self.user)

    def test_other_accounts_grants_not_inherited(self):
        self.db.add(UserRole(user_id=str(uuid4()), role='admin'))
        self.db.commit()
        with self.assertRaises(HTTPException):
            require_roles('admin')(self.user, self.db)

    def test_verified_identity_uses_existing_bridge(self):
        with patch('app.core.dependencies.decode_supabase_token', return_value={'sub': self.uid, 'email': self.user.email}):
            self.assertEqual(get_current_user('verified', self.db).id, self.user.id)

    def test_matching_email_cannot_relink_another_identity(self):
        with patch('app.core.dependencies.decode_supabase_token', return_value={'sub': str(uuid4()), 'email': self.user.email}):
            with self.assertRaises(HTTPException) as err:
                get_current_user('verified', self.db)
            self.assertEqual(err.exception.status_code, 409)
        self.assertEqual(self.db.query(User).count(), 1)

    def test_invalid_token_denied(self):
        with patch('app.core.dependencies.decode_supabase_token', return_value=None):
            with self.assertRaises(HTTPException) as err:
                get_current_user('forged', self.db)
            self.assertEqual(err.exception.status_code, 401)
        with patch.object(settings, 'SUPABASE_JWT_SECRET', 'test-key'):
            self.assertIsNone(decode_supabase_token('forged'))
