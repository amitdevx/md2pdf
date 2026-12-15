#!/usr/bin/env python3
"""Compare real release artifacts; requires PyMuPDF and psutil (audit utilities)."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import time
import pymupdf
import psutil

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--baseline', required=True, help='Path to the baseline CLI JavaScript entry')
parser.add_argument('--candidate', required=True, help='Path to the candidate CLI JavaScript entry')
parser.add_argument('--output', required=True)
parser.add_argument('--documents', type=int, default=100)
parser.add_argument('--pages', type=int, default=10)
parser.add_argument('--repetitions', type=int, default=3)
parser.add_argument('--concurrency', type=int, default=4)
parser.add_argument('--browser', required=True)
args = parser.parse_args()
assert args.documents > 0 and args.pages >= 10 and args.repetitions >= 2
root = Path(args.output).resolve()
root.mkdir(parents=True, exist_ok=True)
cohorts = ['text', 'mermaid', 'math', 'obsidian', 'markdown', 'mixed']
node = shutil.which('node')
assert node
cli = {name: str(Path(getattr(args, name)).resolve()) for name in ['baseline', 'candidate']}
manifest = {
    'parameters': vars(args), 'node': subprocess.check_output([node, '--version'], text=True).strip(),
    'os': platform.platform(), 'render_dpi': 150,
    'entries': {name: {'path': file, 'sha256': hashlib.sha256(Path(file).read_bytes()).hexdigest(),
                       'version': subprocess.check_output([node, file, '--version'], text=True).strip()} for name, file in cli.items()},
}
(root / 'manifest.json').write_text(json.dumps(manifest, indent=2))
for cohort in cohorts:
    directory = root / 'fixtures' / cohort
    directory.mkdir(parents=True, exist_ok=True)
    for index in range(args.documents):
        pages = []
        for page in range(args.pages):
            body = f'# {cohort.title()} document {index} page {page + 1}\n\nPAGE_TOKEN_{page + 1:02d}\n\n'
            body += ('A controlled document paragraph preserves ordinary prose, wrapping, and content order. ' * 12) + '\n\n'
            if cohort in ['math', 'mixed']:
                body += '$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$\n\n'
            if cohort in ['obsidian', 'mixed']:
                body += '==Highlighted phrase== and [[Document Link]].\n\n> [!note]\n> Complete callout body.\n\n'
            if cohort in ['markdown', 'mixed']:
                body += '- First list item\n- Second list item\n\n| ID | Status |\n|---|---|\n| T001 | Complete |\n\n```js\nconst answer = 42;\n```\n\n'
            if cohort in ['mermaid', 'mixed'] and page == 0:
                body += '```mermaid\ngraph LR\nA[Benchmark Start] -->|visible edge| B[Benchmark Finish]\n```\n\n'
            pages.append(body)
        (directory / f'document-{index:03d}.md').write_text('\n'.join(pages))

records = []
for repetition in range(args.repetitions):
    for cohort in cohorts:
        # Alternate order across repetitions to reduce systematic temperature bias.
        versions = ['baseline', 'candidate'] if repetition % 2 == 0 else ['candidate', 'baseline']
        for version in versions:
            home = root / 'runtime' / f'{repetition}-{cohort}-{version}'
            for cache in ['cold', 'warm']:
                name = f'{repetition + 1:02d}-{cohort}-{version}-{cache}'
                directory = root / 'runs' / name
                if (directory / 'result.json').exists():
                    records.append(json.loads((directory / 'result.json').read_text()))
                    continue
                directory.mkdir(parents=True, exist_ok=True)
                output = directory / 'pdfs'
                output.mkdir(exist_ok=True)
                command = [node, cli[version], str(root / 'fixtures' / cohort), '-o', str(output),
                           '--force', '--offline', '--h1-new-page', '--concurrency', str(args.concurrency)]
                env = {**os.environ, 'MD2PDF_HOME': str(home), 'MD2PDF_BROWSER': str(Path(args.browser).resolve())}
                (directory / 'command.json').write_text(json.dumps(command, indent=2))
                peak = 0
                start = time.monotonic()
                with (directory / 'conversion.log').open('w') as log:
                    process = subprocess.Popen(command, env=env, stdout=log, stderr=subprocess.STDOUT)
                    parent = psutil.Process(process.pid)
                    while process.poll() is None:
                        try:
                            tree = [parent] + parent.children(recursive=True)
                            memory = sum(p.memory_info().rss for p in tree if p.is_running())
                            peak = max(peak, memory)
                        except (psutil.NoSuchProcess, psutil.AccessDenied):
                            pass
                        time.sleep(0.05)
                    status = process.wait()
                wall = time.monotonic() - start
                success = 0
                failed = []
                inspected_pages = 0
                evidence = []
                for index in range(args.documents):
                    file = output / f'document-{index:03d}.pdf'
                    try:
                        assert file.exists() and file.stat().st_size > 0, 'missing/empty PDF'
                        doc = pymupdf.open(file)
                        assert len(doc) >= args.pages, f'expected at least {args.pages} actual pages, got {len(doc)}'
                        text = ''.join(page.get_text() for page in doc)
                        positions = []
                        for number in range(args.pages):
                            marker = f'PAGE_TOKEN_{number + 1:02d}'
                            assert text.count(marker) == 1, f'missing/duplicated page marker {number + 1}'
                            positions.append(text.index(marker))
                        assert positions == sorted(positions), 'document section order changed'
                        if cohort in ['markdown', 'mixed']:
                            assert 'const answer = 42;' in text, 'code example changed or missing'
                        if cohort in ['mermaid', 'mixed']:
                            assert 'Benchmark Start' in text and 'Benchmark Finish' in text, 'missing rendered diagram labels'
                            assert 'graph LR' not in text, 'raw Mermaid source instead of diagram'
                        if cohort in ['math', 'mixed']:
                            fonts = [font[3] for page in doc for font in page.get_fonts()]
                            assert any('KaTeX' in font for font in fonts), 'missing equation fonts'
                        if cohort in ['obsidian', 'mixed']:
                            assert 'Complete callout body.' in text, 'missing callout body'
                        hashes = []
                        for number, page in enumerate(doc):
                            assert page.get_text().strip(), f'blank page {number + 1}'
                            for block in page.get_text('dict')['blocks']:
                                for line in block.get('lines', []):
                                    for span in line['spans']:
                                        x0, y0, x1, y1 = span['bbox']
                                        assert x0 >= -1 and y0 >= -1 and x1 <= page.rect.width + 1 and y1 <= page.rect.height + 1, f'text outside page {number + 1}'
                            raster = page.get_pixmap(dpi=150)
                            hashes.append(hashlib.sha256(raster.samples).hexdigest())
                            if index == 0:
                                raster.save(directory / f'sample-page-{number + 1:02d}.png')
                            inspected_pages += 1
                        if index == 0:
                            (directory / 'sample.txt').write_text(text)
                        evidence.append({'file': str(file.relative_to(root)), 'pages': len(doc), 'page_raster_sha256': hashes})
                        success += 1
                    except Exception as error:
                        failed.append({'file': str(file), 'error': str(error)})
                record = {'run': name, 'version': version, 'cohort': cohort, 'cache': cache, 'repetition': repetition + 1,
                          'exit': status, 'wall_seconds': wall, 'peak_process_tree_rss_bytes': peak,
                          'successful_pdfs': success, 'failed_pdfs': failed, 'inspected_pages': inspected_pages,
                          'successful_pdfs_per_second': success / wall, 'status': 'PASS' if status == 0 and not failed else 'FAIL',
                          'visual_status': 'NEEDS_VISUAL_REVIEW'}
                (directory / 'pdf-validation.json').write_text(json.dumps(evidence, indent=2))
                (directory / 'result.json').write_text(json.dumps(record, indent=2))
                records.append(record)
                (root / 'results.json').write_text(json.dumps(records, indent=2))
                print(f'{name}: {record["status"]}, {success}/{args.documents} PDFs, {wall:.2f}s, {peak / 1048576:.1f} MiB', flush=True)
(root / 'results.json').write_text(json.dumps(records, indent=2))
if any(record['status'] != 'PASS' for record in records):
    raise SystemExit(1)
