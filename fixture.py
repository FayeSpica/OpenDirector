from io import BytesIO
from pathlib import Path
from uuid import UUID, uuid4

from PIL import Image, ImageDraw
from opendirector.domain.creation.commands import parse_command
from opendirector.infrastructure.creation_projects import CreationProjects
from opendirector.infrastructure.creation_uploads import CreationUploads
from opendirector.infrastructure.local_projects import LocalProjects
from opendirector.installation import data_root, legacy_workspace
from opendirector.wiring import configure_runtime

configure_runtime()


def execute(repo, project, kind, payload, session=None):
    receipt = repo.execute(parse_command(dict(type=kind, projectId=project, commandId=uuid4(), payload=payload)),
                           session=session)
    assert receipt.status == 'applied', receipt


old = CreationProjects(LocalProjects(legacy_workspace()))
current = CreationProjects(LocalProjects(data_root()))
legacy = UUID('31fb6475-cb42-4e02-82b2-11803209be01')
extra = UUID('31fb6475-cb42-4e02-82b2-11803209be02')
initial = UUID('31fb6475-cb42-4e02-82b2-11803209be03')
execute(current, initial, 'project.create', dict(name='Current workspace'))
execute(old, legacy, 'project.create', dict(name='A Legacy canvas'))
execute(old, extra, 'project.create', dict(name='Z Copy and verify fixture'))

pixels = Image.new('RGB', (420, 240), '#1d3557')
drawing = ImageDraw.Draw(pixels)
drawing.rectangle((24, 24, 396, 216), outline='#a8dadc', width=4)
drawing.ellipse((270, 68, 336, 134), fill='#e9c46a')
drawing.polygon([(24, 210), (155, 92), (250, 210)], fill='#457b9d')
drawing.text((45, 45), 'Legacy project fixture', fill='#f1faee', font_size=22)
data = BytesIO()
pixels.save(data, 'PNG')

session = str(uuid4())
old.open(legacy, session)
handle = uuid4()
upload = CreationUploads(old).begin(legacy, handle, session, 'Legacy image fixture.png', expected_kind='image')
upload.write(data.getvalue())
upload.finish()
execute(old, legacy, 'asset.import', dict(uploadHandle=handle, name='Legacy image fixture.png', expectedKind='image'), session)
asset = old.snapshot(legacy).assets[-1]
ref = dict(assetId=asset.id, revision=asset.revision, fingerprint=asset.fingerprint, kind=asset.kind)
execute(old, legacy, 'canvas.show', dict(item=dict(id=uuid4(), projectId=legacy, kind='image',
    position=dict(x=100, y=100), binding=dict(role='material', objectRef=ref))), session)
old.local.release(session)

with (old.root/'Z Copy and verify fixture'/'synthetic-timing.bin').open('wb') as sample:
    sample.truncate(1024 ** 3)
