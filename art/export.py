"""Export the saved Blender scene without saving or regenerating it."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy

target = Path(__file__).resolve().parents[1] / 'apps/client/public/thumb.glb'
required = {'Idle', 'Tap', 'Slam', 'Locked', 'Pin', 'Struggle', 'Rebound', 'Victory', 'Defeat'}

with TemporaryDirectory(dir=target.parent) as folder:
    candidate = Path(folder) / 'thumb.glb'
    bpy.ops.export_scene.gltf(
        filepath=str(candidate), export_animation_mode='ACTIONS',
        export_apply=False, export_format='GLB'
    )
    with candidate.open('rb') as asset:
        asset.seek(12)
        size = int.from_bytes(asset.read(4), 'little')
        asset.seek(20)
        data = json.loads(asset.read(size))
    clips = {clip['name'] for clip in data.get('animations', []) if clip['channels']}
    missing = required - clips
    if missing or not data.get('meshes'):
        raise ValueError(f"Invalid thumb export. Missing clips: {sorted(missing)}")
    candidate.replace(target)
    print(f"Exported {target} with {len(clips)} clips")
