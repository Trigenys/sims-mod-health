"""Allow historical macOS builds without enabling macOS health evaluation.

Revision ID: 0007_game_patch_platforms
Revises: 0006_game_content_manifest
"""
from alembic import op
import sqlalchemy as sa

revision = "0007_game_patch_platforms"
down_revision = "0006_game_content_manifest"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("ck_game_patches_platform", "game_patches", type_="check")
    op.create_check_constraint(
        "ck_game_patches_platform", "game_patches", "platform IN ('windows', 'mac')"
    )


def downgrade() -> None:
    # Never discard historical rows to force a downgrade.
    count = op.get_bind().scalar(sa.text("SELECT count(*) FROM game_patches WHERE platform <> 'windows'"))
    if count:
        raise RuntimeError("Cannot downgrade while non-Windows game patch records exist")
    op.drop_constraint("ck_game_patches_platform", "game_patches", type_="check")
    op.create_check_constraint(
        "ck_game_patches_platform", "game_patches", "platform IN ('windows')"
    )
