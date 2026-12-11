"""Admin helper for the browser auth tests (frontend/e2e/auth.spec.ts).

The Playwright suite cannot open a real inbox, so it asks the Firebase Admin SDK for the same
one-time codes Firebase would email (generate_*_link) and opens them in the app. It also removes the
disposable test accounts afterwards. Only addresses matching TEST_PATTERN can be touched.

Usage (from backend/):  .venv/Scripts/python -m tests.e2e_admin <command> <email>
  verify-code <email>   print the oobCode of an email-verification link
  reset-code <email>    print the oobCode of a password-reset link
  exists <email>        print "yes" or "no"
  create <email>        create a verified test account; password read from the E2E_PASSWORD env var
                        (shared signed-in account for the analytics browser tests)
  delete <email>        delete the Firebase user and users/{uid} data
"""

import os
import re
import sys
import time
from urllib.parse import parse_qs, urlparse

from firebase_admin import auth

from app.core.firebase import get_app, get_db

TEST_PATTERN = re.compile(r"^sportsense-e2e\+[a-z0-9]+@example\.com$")


def _code(link: str) -> str:
    return parse_qs(urlparse(link).query)["oobCode"][0]


def _with_throttle_retry(fn, email: str, app, max_wait_s: int = 150) -> str:
    """Firebase throttles email action codes per account (~1/minute) right after the app sends one.
    That is expected anti-abuse behaviour, so wait and retry instead of failing."""
    deadline = time.time() + max_wait_s
    while True:
        try:
            return fn(email, app=app)
        except Exception as exc:  # noqa: BLE001
            body = getattr(getattr(exc, "http_response", None), "text", "") or str(exc)
            if "TOO_MANY_ATTEMPTS_TRY_LATER" not in body or time.time() > deadline:
                raise
            time.sleep(10)


def main(cmd: str, email: str) -> None:
    if not TEST_PATTERN.match(email):
        raise SystemExit(f"refusing to touch non-test account {email!r}")
    app = get_app()
    if cmd == "verify-code":
        print(_code(_with_throttle_retry(auth.generate_email_verification_link, email, app)))
    elif cmd == "reset-code":
        print(_code(_with_throttle_retry(auth.generate_password_reset_link, email, app)))
    elif cmd == "exists":
        try:
            auth.get_user_by_email(email, app=app)
            print("yes")
        except auth.UserNotFoundError:
            print("no")
    elif cmd == "create":
        password = os.environ.get("E2E_PASSWORD", "")
        if len(password) < 8:
            raise SystemExit("set E2E_PASSWORD (8+ characters) for the test account")
        user = auth.create_user(email=email, password=password, email_verified=True,
                                display_name="E2E Viewer", app=app)
        print(user.uid)
    elif cmd == "delete":
        try:
            uid = auth.get_user_by_email(email, app=app).uid
        except auth.UserNotFoundError:
            print("absent")
            return
        user_ref = get_db().collection("users").document(uid)
        for d in user_ref.collection("saved_comparisons").stream():
            d.reference.delete()
        user_ref.delete()
        auth.delete_user(uid, app=app)
        print("deleted")
    else:
        raise SystemExit(f"unknown command {cmd}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
