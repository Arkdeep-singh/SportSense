"""SportSense CAP data pipeline CLI.

Run from the repository root:
    python -m data_pipeline.run ingest            # download raw snapshots (reuses existing files)
    python -m data_pipeline.run transform         # build + validate Firestore documents
    python -m data_pipeline.run seed [--dry-run]  # idempotent upload to Firestore
    python -m data_pipeline.run verify            # compare Firestore against local documents
    python -m data_pipeline.run all
"""

import argparse
import logging
import sys

from .config import SEASONS


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="data_pipeline")
    parser.add_argument("step", choices=["ingest", "transform", "seed", "verify", "all"])
    parser.add_argument("--seasons", nargs="+", default=SEASONS)
    parser.add_argument("--refresh", action="store_true", help="re-download even if snapshots exist")
    parser.add_argument("--dry-run", action="store_true", help="seed: report planned writes only")
    parser.add_argument("--force", action="store_true", help="seed: rewrite docs even if unchanged")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s",
                        datefmt="%H:%M:%S")

    if args.step in ("ingest", "all"):
        from .ingest.fetch import run_ingest
        run_ingest(args.seasons, refresh=args.refresh)
    if args.step in ("transform", "all"):
        from .transform.build import run_transform
        if not run_transform(args.seasons):
            return 1
    if args.step in ("seed", "all"):
        from .seed_firestore import run_seed
        run_seed(dry_run=args.dry_run, force=args.force)
    if args.step in ("verify", "all") and not args.dry_run:
        from .verify_firestore import run_verify
        if not run_verify():
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
