from pathlib import Path
import re

root = Path(__file__).resolve().parent
markup = (root / 'index.html').read_text(encoding='utf-8')
css = (root / 'styles.css').read_text(encoding='utf-8')
markup = re.sub(r'<link rel="stylesheet" href="styles\.css(?:\?[^"]*)?">',
                lambda _: '<style>\n' + css + '\n</style>', markup)
for name in ('site-capabilities.js', 'plan-model.js', 'model.js', 'page-scopes.js', 'plan-ui.js', 'app.js'):
    script = (root / name).read_text(encoding='utf-8').replace('</script', '<\\/script')
    markup = re.sub(rf'<script src="{re.escape(name)}(?:\?[^"]*)?"></script>',
                    lambda _: '<script>\n' + script + '\n</script>', markup)
target = root / 'dist' / 'index.html'
target.parent.mkdir(exist_ok=True)
target.write_text(markup, encoding='utf-8')
sku_entry = root / 'sku' / 'index.html'
sku_entry.write_text(markup, encoding='utf-8')
print(f'Static entry ready: {target} ({target.stat().st_size:,} bytes)')
