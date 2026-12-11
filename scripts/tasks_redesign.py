"""Preview or undo the one-time Tasks redesign migration.

The migration itself runs automatically when the server starts. Use this script to
look before deploying, or to undo it afterwards. The database comes from the
DATABASE_URL environment variable, so the address stays out of shell history:

    DATABASE_URL=... .venv/bin/python scripts/tasks_redesign.py dry-run
    DATABASE_URL=... .venv/bin/python scripts/tasks_redesign.py restore

dry-run  migrates inside a transaction, prints how many items of each kind it
         would create, then rolls everything back. Nothing is saved.
restore  puts tasks and steps back from the backup_tasks_redesign_* tables and
         clears the migration marker. Deploy the previous app version first,
         or the next server start migrates again.
"""
import os
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.app import migrations  # noqa: E402
from backend.app.database import Base, init_engine  # noqa: E402


def main(command: str) -> int:
    url = os.getenv("DATABASE_URL", "")
    if not url:
        print("Set DATABASE_URL first.")
        return 2
    scratch = None
    if command == "dry-run" and url.startswith("sqlite:///"):
        # SQLite's Python driver commits table changes outside the transaction, so a
        # rollback would not undo them. Dry-run a temporary copy of the file instead.
        source = Path(url.removeprefix("sqlite:///"))
        scratch = Path(tempfile.mkdtemp()) / "dry-run.db"
        shutil.copy2(source, scratch)
        url = f"sqlite:///{scratch}"
    engine = init_engine(url)
    try:
        if command == "dry-run":
            with engine.connect() as connection:
                transaction = connection.begin()
                try:
                    Base.metadata.create_all(bind=connection)
                    migrations.add_item_columns_if_missing(connection)
                    counts = migrations.redesign_tasks_once(connection)
                finally:
                    transaction.rollback()
            if counts is None:
                print("Already migrated; nothing would change.")
            else:
                print("Would create or convert:", ", ".join(f"{n} {kind}" for kind, n in sorted(counts.items())) or "nothing")
                print("Rolled back. Nothing was saved.")
        elif command == "restore":
            migrations.restore_tasks_backup(engine)
            print("Tasks and steps restored from the backup. Migration marker cleared.")
        else:
            print(__doc__)
            return 2
    finally:
        engine.dispose()
        if scratch:
            shutil.rmtree(scratch.parent, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else ""))
