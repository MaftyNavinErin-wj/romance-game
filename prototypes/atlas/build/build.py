"""从项目根目录执行 python prototypes/atlas/build/build.py <临时输出目录>。

依赖 Node、playwright-core、Chrome，以及 Python 的 NumPy 和 Pillow。
可设 CHROME_BIN 指向本机的 Chromium。导出的规则数据、全国地形、
T02/T06 独立试片和拼接图均写到指定目录。
"""
from argparse import ArgumentParser
from pathlib import Path
import subprocess
import sys


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    output = parser.parse_args().output.resolve()
    recipes = Path(__file__).resolve().parent
    output.mkdir(parents=True, exist_ok=True)
    subprocess.run(['node', recipes/'export-atlas.cjs', output], check=True)
    for recipe in ('build-atlas-terrain.py', 'build-crossing-proof.py'):
        subprocess.run([sys.executable, recipes/recipe, output], check=True)


if __name__ == '__main__':
    main()
