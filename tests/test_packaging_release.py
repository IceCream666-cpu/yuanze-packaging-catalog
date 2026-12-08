"""Client 1.56 publishes the approved complete-pump model and preserves other assets."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import struct
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('packaging_showroom_builder', ROOT / 'scripts/build_customer_showroom.py')
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class PackagingApprovalTests(unittest.TestCase):
    def test_only_the_32_reviewed_models_and_two_animation_scripts_are_added(self):
        self.assertEqual(len(builder.PACKAGING_ASSETS), 34)
        self.assertEqual(sum(kind == 'model' for kind in builder.PACKAGING_ASSETS.values()), 32)
        approval = json.loads((builder.MOTION_CLIENT / 'packaging-manifest.json').read_text())
        featured = json.loads((builder.MOTION_CLIENT / 'src/featured.json').read_text())
        approved_ids = [approval['posterId'], *(item['posterId'] for item in approval['additionalProducts'])]
        self.assertEqual(len(approved_ids), 32)
        self.assertEqual(len(featured), 31)
        self.assertFalse({f'poster-{n:03}' for n in range(74, 79)} & {item['id'] for item in featured})
        self.assertEqual(set(approved_ids), {item['id'] for item in featured} | {'poster-080'})
        self.assertFalse({'poster-074', 'poster-075', 'poster-076', 'poster-077', 'poster-078'} & set(approved_ids))
        files = {'unrelated.webp': b'preserved'}
        builder.packaging_files(files, builder.MOTION_CLIENT)
        self.assertEqual(files['unrelated.webp'], b'preserved')
        self.assertEqual(set(files) - {'unrelated.webp'},
                         {f'assets/packaging/{name}' for name in builder.PACKAGING_ASSETS})
        glb = files['assets/packaging/poster-012-v2.glb']
        self.assertEqual(struct.unpack_from('<4sII', glb), (b'glTF', 2, len(glb)))
        json_length, chunk_type = struct.unpack_from('<II', glb, 12)
        self.assertEqual(chunk_type, 0x4e4f534a)
        model = json.loads(glb[20:20 + json_length])
        roots = model['scenes'][model.get('scene', 0)]['nodes']
        self.assertEqual({model['nodes'][index]['name'] for index in roots}, {'Jar', 'OuterCap', 'InnerLid', 'PaperLabel', 'LogoPrint', 'ProductPrint'})
        self.assertEqual(len(model['meshes']), 11)
        self.assertFalse(model.get('animations'))
        self.assertFalse(model.get('cameras'))
        self.assertNotIn('KHR_lights_punctual', model.get('extensions', {}))
        self.assertTrue(all('bufferView' in image and 'uri' not in image for image in model['images']))

    def test_hand_input_build_contains_only_verified_runtime_assets(self):
        files = {}
        builder.hand_input_files(files, builder.MOTION_CLIENT)
        self.assertEqual(set(files), {
            'assets/hand-input/hand-input.js', 'assets/hand-input/vendor/vision_bundle.mjs',
            'assets/hand-input/vendor/hand_landmarker.task', 'assets/hand-input/vendor/wasm/vision_wasm_internal.js',
            'assets/hand-input/vendor/wasm/vision_wasm_nosimd_internal.js',
            'assets/hand-input/vendor/wasm/vision_wasm_nosimd_internal.wasm',
            'assets/hand-input/vendor/wasm/vision_wasm_internal.wasm', 'assets/hand-input/vendor/LICENSE',
            'assets/hand-input/vendor/NOTICE',
        })
        self.assertEqual(files['assets/hand-input/vendor/wasm/vision_wasm_internal.wasm'][:4], b'\x00asm')
        with patch.object(builder.json, 'loads', return_value={'vendor/vision_bundle.mjs': '0' * 64}):
            with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                builder.hand_input_files({}, builder.MOTION_CLIENT)

    def test_complete_pump_is_published_and_beach_has_approved_independent_logo(self):
        files={};builder.packaging_files(files,builder.MOTION_CLIENT)
        glb=files['assets/packaging/poster-071-v2.glb']
        self.assertEqual(hashlib.sha256(glb).hexdigest(),'624addecf5784e6daebcc937a0e96b51015dcb88c44d0ad02001383ee2d52649')
        length=struct.unpack_from('<I',glb,12)[0];model=json.loads(glb[20:20+length])
        roots=model['scenes'][model.get('scene',0)]['nodes']
        self.assertEqual({model['nodes'][i]['name'] for i in roots},{'Body','PumpAssembly','Label','LogoInk'})
        self.assertEqual(hashlib.sha256(files['assets/packaging/poster-012-v2.glb']).hexdigest(),'1181aa8d8738901d12c6cee3790007fd09143f4007e3124cea8a0b398deda643')

    def test_approval_identity_path_hash_and_duplicate_changes_are_rejected(self):
        approved = json.loads((builder.MOTION_CLIENT / 'packaging-manifest.json').read_text())
        mutations = [
            lambda m: m.update(scope='unapproved'),
            lambda m: m.update(publicationApproved=False),
            lambda m: m.pop('publicationApproved'),
            lambda m: m['additionalProducts'].append({'posterId': 'poster-999'}),
            lambda m: m['additionalProducts'][0]['components'].append('Contents'),
            lambda m: m.update(posterId='poster-999'),
            lambda m: m.update(containsFormula=True),
            lambda m: m['components'].append('Contents'),
            lambda m: m['files'].pop(),
            lambda m: m['files'].__setitem__(1, m['files'][0]),
            lambda m: m['files'][0].update(file='../private.glb'),
            lambda m: m['files'][0].update(productionTarget='assets/packaging/../private.glb'),
            lambda m: m['files'][0].update(sha256='0' * 64),
            lambda m: m['files'][1].update(kind='model'),
            lambda m: m['files'][2].update(bytes=1),
        ]
        original = builder.source_file
        for index, mutate in enumerate(mutations):
            with self.subTest(index=index), tempfile.TemporaryDirectory() as directory:
                manifest = copy.deepcopy(approved)
                mutate(manifest)
                path = Path(directory) / 'approval.json'
                path.write_text(json.dumps(manifest))
                with patch.object(builder, 'source_file', side_effect=lambda source, name:
                                  path if name == 'packaging-manifest.json' else original(source, name)):
                    with self.assertRaises(ValueError):
                        builder.packaging_files({}, builder.MOTION_CLIENT)

    def test_approved_model_cannot_replace_an_existing_route(self):
        with self.assertRaisesRegex(ValueError, 'cannot replace'):
            builder.packaging_files({'assets/packaging/poster-012-v2.glb': b'existing'}, builder.MOTION_CLIENT)

    def test_preview_preparation_copies_only_validated_assets_to_the_production_routes(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            shutil.copytree(builder.MOTION_CLIENT / 'packaging-assets', base / 'packaging-assets')
            shutil.copyfile(builder.MOTION_CLIENT / 'packaging-manifest.json', base / 'packaging-manifest.json')
            self.assertEqual(builder.prepare_packaging_assets(base), len(builder.PACKAGING_ASSETS))
            expected = {f'assets/packaging/{name}' for name in builder.PACKAGING_ASSETS}
            self.assertEqual({path.relative_to(base / 'public').as_posix()
                              for path in (base / 'public').rglob('*') if path.is_file()}, expected)
            for name in builder.PACKAGING_ASSETS:
                self.assertEqual((base / 'public/assets/packaging' / name).read_bytes(),
                                 (base / 'packaging-assets' / name).read_bytes())
            model = base / 'packaging-assets/poster-012-v2.glb'
            model.write_bytes(b'tampered')
            with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                builder.prepare_packaging_assets(base)
            self.assertNotEqual((base / 'public/assets/packaging/poster-012-v2.glb').read_bytes(), b'tampered')

    def test_preview_preparation_rejects_symlinked_output_directories(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            shutil.copytree(builder.MOTION_CLIENT / 'packaging-assets', base / 'packaging-assets')
            shutil.copyfile(builder.MOTION_CLIENT / 'packaging-manifest.json', base / 'packaging-manifest.json')
            (base / 'public/assets').mkdir(parents=True)
            (base / 'private').mkdir()
            (base / 'public/assets/packaging').symlink_to(base / 'private', target_is_directory=True)
            with self.assertRaisesRegex(ValueError, 'symlink'):
                builder.prepare_packaging_assets(base)
            self.assertEqual(list((base / 'private').iterdir()), [])


class BuildGraphTests(unittest.TestCase):
    def fixture(self, base):
        graph = {
            'index.html': {'file': 'preview.js', 'isEntry': True, 'css': ['preview.css'],
                           'dynamicImports': ['src/structure/PackagingDetail.jsx']},
            'src/structure/PackagingDetail.jsx': {'file': 'assets/packaging/PackagingDetail-12345678.js',
                           'css': ['assets/packaging/PackagingDetail-abcdefgh.css'],
                           'dynamicImports': ['src/structure/packaging-scene.js']},
            'src/structure/packaging-scene.js': {'file': 'assets/packaging/packaging-scene-87654321.js'},
        }
        release = base / 'release'
        names = {'index.html', 'preview.js', 'preview.css',
                 'assets/packaging/PackagingDetail-12345678.js',
                 'assets/packaging/PackagingDetail-abcdefgh.css',
                 'assets/packaging/packaging-scene-87654321.js'}
        for name in names:
            path = release / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(name)
        (release / '.vite').mkdir()
        (release / '.vite/manifest.json').write_text(json.dumps(graph))
        return release, graph, names

    def test_reachable_nested_dynamic_js_and_css_are_inventoried(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            _, _, expected = self.fixture(base)
            for edition in ('client16', 'client122'):
                with self.subTest(edition=edition):
                    self.assertEqual(builder.release_file_names(base, edition), expected)
            for edition in ('client1', 'client12', 'client13', 'client14', 'client15'):
                self.assertEqual(builder.release_file_names(base, edition), set(builder.CLIENT_ENTRYPOINTS))

    def test_unreachable_missing_traversal_and_arbitrary_build_files_are_rejected(self):
        mutations = [
            lambda g: g['index.html'].update(file='../preview.js'),
            lambda g: g['src/structure/packaging-scene.js'].update(file='assets/packaging/../private.js'),
            lambda g: g['src/structure/packaging-scene.js'].update(file='assets/other/model-12345678.js'),
            lambda g: g['index.html'].update(dynamicImports=[]),
            lambda g: g['index.html'].update(imports=['missing-key']),
            lambda g: g['index.html'].update(assets=['private.json']),
            lambda g: g['index.html'].update(css=['preview.css', '../private.css']),
            lambda g: g['src/structure/packaging-scene.js'].update(isEntry=True),
        ]
        for index, mutate in enumerate(mutations):
            with self.subTest(index=index), tempfile.TemporaryDirectory() as directory:
                base = Path(directory)
                release, graph, _ = self.fixture(base)
                mutate(graph)
                (release / '.vite/manifest.json').write_text(json.dumps(graph))
                with self.assertRaises(ValueError):
                    builder.release_file_names(base, 'client122')
        for name in ('private.json', 'assets/packaging/extra-12345678.js', 'preview.js.map'):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as directory:
                base = Path(directory)
                release, _, _ = self.fixture(base)
                (release / name).write_text('unreviewed')
                with self.assertRaisesRegex(ValueError, 'differs from its build graph'):
                    builder.release_file_names(base, 'client122')

    def test_symlinked_chunks_and_parent_directories_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            release, _, _ = self.fixture(base)
            path = release / 'assets/packaging/packaging-scene-87654321.js'
            path.unlink()
            path.symlink_to(release / 'preview.js')
            with self.assertRaisesRegex(ValueError, 'symlink'):
                builder.release_file_names(base, 'client122')
            with self.assertRaisesRegex(ValueError, 'symlink'):
                builder.source_file(release, path.relative_to(release).as_posix())
            (release / 'alias').symlink_to(release / 'assets', target_is_directory=True)
            with self.assertRaisesRegex(ValueError, 'symlink'):
                builder.source_file(release, 'alias/packaging/PackagingDetail-12345678.js')

    def test_stamped_chunk_and_graph_tampering_are_rejected_before_packaging(self):
        for tamper_graph in (False, True):
            with self.subTest(tamper_graph=tamper_graph), tempfile.TemporaryDirectory() as directory:
                base = Path(directory)
                release, graph, names = self.fixture(base)
                stamp = {'version': 'client1.22', 'sourceSha256': 'source',
                         'files': {name: hashlib.sha256((release / name).read_bytes()).hexdigest() for name in names},
                         'viteManifestSha256': hashlib.sha256((release / '.vite/manifest.json').read_bytes()).hexdigest()}
                (release / 'build.json').write_text(json.dumps(stamp))
                if tamper_graph:
                    (release / '.vite/manifest.json').write_text(json.dumps(graph, indent=2))
                else:
                    (release / 'assets/packaging/packaging-scene-87654321.js').write_text('tampered')
                with patch.object(builder, 'client_directory', return_value=base), \
                        patch.object(builder, 'client_source_hash', return_value='source'):
                    with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                        builder.client_files({}, 'client122')


class RecursiveSourceTests(unittest.TestCase):
    def test_nested_source_and_static_asset_edits_change_the_source_stamp(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            names = ['src/main.jsx', 'src/structure/vendor/three.module.js', 'src/structure/packaging-detail.css',
                     'index.html', 'vite.config.js', 'package.json', 'assets-manifest.json',
                     'featured-manifest.json', 'prepare-assets.py', 'display-derivatives.json',
                     'optimize-display-assets.py', 'packaging-manifest.json',
                     *(f'packaging-assets/{name}' for name in builder.PACKAGING_ASSETS)]
            for name in names:
                path = base / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(name)
            with patch.object(builder, 'client_directory', return_value=base):
                before = builder.client_source_hash('client122')
                for name in ['src/structure/vendor/three.module.js', 'src/structure/packaging-detail.css',
                             'packaging-assets/poster-012-v2.glb', 'packaging-manifest.json']:
                    path = base / name
                    original = path.read_bytes()
                    path.write_bytes(original + b'changed')
                    self.assertNotEqual(builder.client_source_hash('client122'), before, name)
                    path.write_bytes(original)
                (base / 'src/structure/new.js').write_text('new nested source')
                self.assertNotEqual(builder.client_source_hash('client122'), before)

    def test_original_flat_client1_source_stamp_is_still_valid(self):
        stamp = json.loads((builder.CLIENT / 'release/build.json').read_text())
        self.assertEqual(builder.client_source_hash('client1'), stamp['sourceSha256'])


class BuiltPackagingLazyLoadTests(unittest.TestCase):
    def test_initial_import_graph_excludes_three_gsap_model_and_detail_styles(self):
        client = builder.MOTION_CLIENT
        names = builder.release_file_names(client, 'client122')
        graph = json.loads((client / 'release/.vite/manifest.json').read_text())
        pending, visited, initial = ['index.html'], set(), set()
        while pending:
            key = pending.pop()
            if key in visited:
                continue
            visited.add(key)
            node = graph[key]
            initial.add(node['file'])
            initial.update(node.get('css', []))
            pending.extend(node.get('imports', []))
        initial_bytes = b'\n'.join((client / 'release' / name).read_bytes() for name in initial)
        deferred_bytes = b'\n'.join((client / 'release' / name).read_bytes() for name in names - initial)
        self.assertNotIn(b'THREE.WebGLRenderer', initial_bytes)
        self.assertIn(b'THREE.WebGLRenderer', deferred_bytes)
        # The lightweight, click-mounted loader legitimately contains the model
        # URL. The eager graph must still exclude its binary and renderer code;
        # the React integration test verifies no request occurs before opening.
        self.assertNotIn('src/structure/packaging-scene.js', visited)
        self.assertNotIn('src/structure/PackagingDetail.jsx', visited)
        self.assertTrue(all(not name.endswith('.glb') for name in initial))
        glb = (client / 'packaging-assets/poster-012-v2.glb').read_bytes()
        self.assertNotIn(glb, initial_bytes)
        self.assertNotIn(b'gsap.min.js', initial_bytes)
        self.assertNotIn(b'ScrollTrigger.min.js', initial_bytes)
        self.assertNotIn(b'.packaging-detail', initial_bytes)
        self.assertTrue(any(name.endswith('.css') for name in names - initial))
        html = (client / 'release/index.html').read_text()
        self.assertNotIn('poster-012-v2.glb', html)
        self.assertNotIn('gsap.min.js', html)
        self.assertNotIn('ScrollTrigger.min.js', html)
