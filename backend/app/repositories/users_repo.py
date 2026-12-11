"""Firestore access for private user data: users/{uid} and users/{uid}/saved_comparisons/{id}.

Every method takes the uid of the *verified token holder* and only ever touches that user's subtree,
so one user can never address another user's documents. Nothing here is cached.
"""

from functools import lru_cache
from typing import Any

from google.api_core import exceptions as gexc
from google.cloud import firestore as gcf

from ..core.firebase import FirebaseNotConfigured, get_db
from .firestore_repo import _translate

USERS = "users"
COMPARISONS = "saved_comparisons"
_DB_ERRORS = (gexc.GoogleAPIError, FirebaseNotConfigured)


def _wrap(fn):
    def inner(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except (gexc.AlreadyExists, gexc.NotFound):
            raise
        except _DB_ERRORS as exc:
            raise _translate(exc) from exc
    return inner


class UsersRepo:
    def _user(self, uid: str):
        return get_db().collection(USERS).document(uid)

    def _comparisons(self, uid: str):
        return self._user(uid).collection(COMPARISONS)

    # ------------------------------------------------------------ profile
    @_wrap
    def get(self, uid: str) -> dict | None:
        snap = self._user(uid).get(timeout=20)
        return snap.to_dict() if snap.exists else None

    @_wrap
    def create_or_touch(self, uid: str, on_create: dict, on_existing: dict) -> dict:
        """Atomically create the profile, or update login fields if it already exists."""
        ref = self._user(uid)
        now = gcf.SERVER_TIMESTAMP
        try:
            ref.create({**on_create, "created_at": now, "updated_at": now, "last_login_at": now}, timeout=20)
        except gexc.AlreadyExists:
            ref.update({**on_existing, "last_login_at": now}, timeout=20)
        return ref.get(timeout=20).to_dict()

    @_wrap
    def update(self, uid: str, fields: dict) -> dict:
        ref = self._user(uid)
        ref.update({**fields, "updated_at": gcf.SERVER_TIMESTAMP}, timeout=20)
        return ref.get(timeout=20).to_dict()

    @_wrap
    def array_add(self, uid: str, field: str, value: Any) -> dict:
        return self.update(uid, {field: gcf.ArrayUnion([value])})

    @_wrap
    def array_remove(self, uid: str, field: str, value: Any) -> dict:
        return self.update(uid, {field: gcf.ArrayRemove([value])})

    # ------------------------------------------------------------ saved comparisons
    @_wrap
    def list_comparisons(self, uid: str, limit: int) -> list[dict]:
        q = self._comparisons(uid).order_by("created_at", direction=gcf.Query.DESCENDING).limit(limit)
        return [{"id": d.id, **d.to_dict()} for d in q.stream(timeout=20)]

    @_wrap
    def count_comparisons(self, uid: str) -> int:
        return int(self._comparisons(uid).count().get(timeout=20)[0][0].value)

    @_wrap
    def get_comparison(self, uid: str, comparison_id: str) -> dict | None:
        snap = self._comparisons(uid).document(comparison_id).get(timeout=20)
        return {"id": snap.id, **snap.to_dict()} if snap.exists else None

    @_wrap
    def create_comparison(self, uid: str, data: dict) -> dict:
        ref = self._comparisons(uid).document()  # server-generated id
        ref.set({**data, "uid": uid, "created_at": gcf.SERVER_TIMESTAMP}, timeout=20)
        return {"id": ref.id, **ref.get(timeout=20).to_dict()}

    @_wrap
    def delete_comparison(self, uid: str, comparison_id: str) -> None:
        self._comparisons(uid).document(comparison_id).delete(timeout=20)

    # ------------------------------------------------------------ account deletion
    @_wrap
    def delete_all(self, uid: str) -> int:
        """Delete the user's subcollection documents and profile. Returns documents deleted."""
        db, deleted = get_db(), 0
        while True:
            docs = list(self._comparisons(uid).limit(400).stream(timeout=20))
            if not docs:
                break
            batch = db.batch()
            for d in docs:
                batch.delete(d.reference)
            batch.commit(timeout=30)
            deleted += len(docs)
        self._user(uid).delete(timeout=20)
        return deleted + 1


@lru_cache
def get_users_repo() -> UsersRepo:
    return UsersRepo()
