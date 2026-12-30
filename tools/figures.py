"""Redraw the data figures of the pick-and-place page from the project's own data, and write them into the page.

Figure 4, the grasp check: the closure traces of six held grips and one empty close, from dex3-grasp-sense
(trials/band_01..06.csv, trials/empty_01.csv), with closure defined as in its config.yaml.
Figure 8, the camera holder: its mesh and fitted spheres, and cuRobo's own spheres for the wrist and palm, seen from
the side, from g1-pickplace (assets/robot/camera_holder, configs/robot).
Figure 9, the reach maps: read cell by cell from the reach test's plot in g1-pickplace
(media/reachability/s3_balanced_angle_count.png), whose colours are the seven levels of its colour bar.

Needs numpy, Pillow, PyYAML and git-lfs. Usage:
  DEX3=~/dev/siemens_work/dex3-grasp-sense PICKPLACE=~/dev/siemens_work/g1-pickplace python3 tools/figures.py
"""

import csv
import glob
import io
import json
import os
import struct
import subprocess
from pathlib import Path

import numpy as np
import yaml
from PIL import Image, ImageDraw, ImageFilter

DEX3 = Path(os.path.expanduser(os.environ.get('DEX3', '~/dev/siemens_work/dex3-grasp-sense')))
PICKPLACE = Path(os.path.expanduser(os.environ.get('PICKPLACE', '~/dev/siemens_work/g1-pickplace')))
PAGE = Path(__file__).resolve().parent.parent / 'projects' / 'pick-and-place.html'
REF = 'origin/faizan/real-pick-session'  # branch with the robot configs
MEDIA_REF = 'github-main'  # the owner's GitHub copy, with the media


def git_show(ref, path, lfs=False):
    data = subprocess.run(['git', '-C', PICKPLACE, 'show', f'{ref}:{path}'], capture_output=True, check=True).stdout
    if lfs:
        data = subprocess.run(['git', '-C', PICKPLACE, 'lfs', 'smudge'], input=data, capture_output=True,
                              check=True).stdout
    return data


def num(v):
    return ('%.1f' % v).rstrip('0').rstrip('.')


# ---------- Figure 4: the grasp check ----------

def closure_figures():
    cfg = yaml.safe_load(open(DEX3 / 'config.yaml'))['kinematic']
    q_open, q_closed = np.array(cfg['poses']['open']), np.array(cfg['poses']['closed_air'])
    joints = cfg['driven_joints']
    band = cfg['closure_band']

    def trace(path):
        rows = list(csv.DictReader(open(path)))
        t = np.array([float(r['t']) for r in rows])
        t -= t[0]
        q = np.array([[float(r[f'q{i}']) for i in range(7)] for r in rows])
        c = ((q[:, joints] - q_open[joints]) / (q_closed[joints] - q_open[joints])).mean(1)
        # time 0: where the closing fingers pass 0.1, after the hand has opened
        k = np.where((t > 4) & (c > 0.10))[0][0]
        t0 = t[k - 1] + (0.10 - c[k - 1]) / (c[k] - c[k - 1]) * (t[k] - t[k - 1])
        return t - t0, c

    held = [trace(p) for p in sorted(glob.glob(str(DEX3 / 'trials' / 'band_0*.csv')))]
    empty = trace(DEX3 / 'trials' / 'empty_01.csv')
    tmin, tmax = -0.5, 4.5

    def chart(w, h, x0, x1, y0, y1, cls, tid):
        px = lambda t: x0 + (t - tmin) / (tmax - tmin) * (x1 - x0)
        py = lambda c: y0 + c * (y1 - y0)

        def path(t, c, step):
            m = (t >= tmin) & (t <= tmax)
            t, c = t[m], c[m]
            idx = list(range(0, len(t), step)) + [len(t) - 1]
            return 'M' + ' L'.join(f'{num(px(t[i]))} {num(py(c[i]))}' for i in idx)

        o = [f'<svg class="chart closure {cls}" viewBox="0 0 {w} {h}" role="img" aria-labelledby="{tid}">',
             f'<title id="{tid}">How far the fingers close, over time, for six grips on the part and one close on '
             'nothing. The six grips level off together in a narrow band below the hand closed on nothing.</title>',
             f'<rect class="band" x="{x0}" y="{num(py(band[1]))}" width="{x1 - x0}" '
             f'height="{num(py(band[0]) - py(band[1]))}"><title>Band of a held part</title></rect>']
        for v in (0, 0.5, 1):
            o.append(f'<line class="grid" x1="{x0}" y1="{num(py(v))}" x2="{x1}" y2="{num(py(v))}" />')
            o.append(f'<text class="tick" x="{x0 - 10}" y="{num(py(v) + 4.5)}" text-anchor="end">{num(v)}</text>')
        for v in range(5):
            o.append(f'<text class="tick" x="{num(px(v))}" y="{y0 + 22}" text-anchor="middle">{v}</text>')
        o.append(f'<text class="tick" x="{x1}" y="{y0 + 44}" text-anchor="end">seconds after the fingers start to '
                 'close</text>')
        o.append(f'<path class="line empty" d="{path(*empty, 1)}"><title>Hand closed on nothing</title></path>')
        for i, (t, c) in enumerate(held, 1):
            o.append(f'<path class="line held" d="{path(t, c, 5)}"><title>Grip {i} on the part</title></path>')
        ye, yh = py(empty[1][-1]), py(np.mean([c[-1] for _, c in held]))
        o.append(f'<text class="label" x="{x1 + 10}" y="{num(ye + 5)}">Empty hand</text>')
        o.append(f'<text class="label" x="{x1 + 10}" y="{num(yh - 4)}">Part held</text>')
        o.append(f'<text class="label sub" x="{x1 + 10}" y="{num(yh + 14)}">six grips</text>')
        o.append('</svg>')
        return '\n'.join(o)

    return [chart(640, 322, 64, 520, 268, 24, 'wide-svg', 'closure-t'),
            chart(400, 300, 40, 300, 246, 22, 'narrow-svg', 'closure-tn')]


# ---------- Figure 9: the reach maps ----------

VIRIDIS = np.array([[68, 1, 84], [68, 57, 131], [49, 104, 142], [33, 145, 140], [53, 183, 121], [144, 215, 67],
                    [253, 231, 37]])  # the colour bar's seven levels, 0 to 6
RAMP = ['#e6e2d9', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e']


def read_reach_plot():
    im = np.asarray(Image.open(io.BytesIO(git_show(MEDIA_REF, 'media/reachability/s3_balanced_angle_count.png')))
                    .convert('RGB')).astype(int)
    d2 = ((VIRIDIS[None, None] - im[:, :, None]) ** 2).sum(-1)
    level, dist = d2.argmin(-1), d2.min(-1)
    cell = dist < 400
    grids = {}
    for name, (x0, x1) in {'w40': (40, 345), 'w60': (395, 700)}.items():
        sub = cell[60:320, x0:x1]
        cols, rows = np.where(sub.mean(0) > 0.05)[0], np.where(sub.mean(1) > 0.05)[0]
        cx0, cx1, cy0, cy1 = x0 + cols.min(), x0 + cols.max(), 60 + rows.min(), 60 + rows.max()
        nx, ny = 29, 21  # x -0.25..0.45 and y 0.15..0.65 m, 0.025 m apart
        cw, ch = (cx1 - cx0 + 1) / nx, (cy1 - cy0 + 1) / ny
        grid = []
        for j in range(ny):
            row = []
            for i in range(nx):
                x, y = int(round(cx0 + (i + 0.5) * cw)), int(round(cy0 + (j + 0.5) * ch))
                patch, pd = level[y - 1:y + 2, x - 1:x + 2].ravel(), dist[y - 1:y + 2, x - 1:x + 2].ravel()
                good = patch[pd < 400]
                v = int(np.bincount(good).argmax()) if len(good) >= 5 else None
                if v is None:  # a star marker covers the centre: read the cell's corners
                    votes = []
                    for dx in (-3.5, -3, 3, 3.5):
                        for dy in (-3.5, -3, 3, 3.5):
                            p = im[int(round(y + dy)), int(round(x + dx))]
                            dd = np.abs(VIRIDIS - p).sum(1)
                            if dd.min() < 40:
                                votes.append(int(dd.argmin()))
                    v = int(np.bincount(votes).argmax()) if votes else None
                row.append(v)
            grid.append(row)
        grids[name] = grid
    return grids


def reach_figures():
    grids = read_reach_plot()
    c, gx0, gy0 = 12, 52, 30
    xs = [-0.25 + i * 0.025 for i in range(29)]
    ys = [0.65 - j * 0.025 for j in range(21)]
    mx = lambda x: gx0 + (x + 0.25) / 0.025 * c + c / 2
    my = lambda y: gy0 + (0.65 - y) / 0.025 * c + c / 2
    out = []
    for key, title in (('w40', 'at most 40°'), ('w60', 'at most 60°')):
        o = [f'<svg class="chart reach" viewBox="0 0 420 416" role="img" aria-label="Map of the table seen from above, '
             f'waist turned {title}: for each spot, how many of six part angles the right hand can grasp. Most is '
             'reachable in a band in front of the robot and to its right; little at the far left and at the back of '
             'the table.">']
        for j, y in enumerate(ys):
            for i, x in enumerate(xs):
                v = grids[key][j][i]
                at = f'x="{num(gx0 + i * c + 1)}" y="{num(gy0 + j * c + 1)}" width="{c - 2}" height="{c - 2}" rx="1.5"'
                if v is None:
                    o.append(f'<rect class="cell unknown" {at}><title>x {x:+.3f} m, y {y:.3f} m: not readable in the '
                             'source plot</title></rect>')
                else:
                    o.append(f'<rect {at} fill="{RAMP[v]}"><title>x {x:+.3f} m, y {y:.3f} m: {v} of 6</title></rect>')
        o.append(f'<line class="edge" x1="{gx0 - 6}" y1="{num(my(0.17))}" x2="{gx0 + 29 * c + 6}" '
                 f'y2="{num(my(0.17))}" />')
        o.append(f'<rect class="robot" x="{num(mx(0) - 7)}" y="{num(my(0.02) - 7)}" width="14" height="14" rx="2" />')
        o.append(f'<text class="note" x="{num(mx(0) + 14)}" y="{num(my(0.02) + 5)}">robot</text>')
        for x in (-0.2, 0, 0.2, 0.4):
            label = '0' if x == 0 else f'{x:+.1f}'.replace('-', '−')
            o.append(f'<text class="tick" x="{num(mx(x))}" y="{num(my(0.02) + 32)}" '
                     f'text-anchor="middle">{label}</text>')
        for y in (0.2, 0.4, 0.6):
            o.append(f'<text class="tick" x="{gx0 - 8}" y="{num(my(y) + 4.5)}" text-anchor="end">{y:.1f}</text>')
        o.append(f'<text class="tick" x="{gx0 + 29 * c}" y="{num(my(0.02) + 52)}" text-anchor="end">metres to the '
                 'robot’s right</text>')
        o.append('<text class="tick" x="4" y="18">metres ahead</text>')
        o.append('</svg>')
        out.append('\n'.join(o))
    return out


# ---------- Figure 8: the camera holder ----------

def holder_figure():
    stl = git_show(REF, 'assets/robot/camera_holder/camera_holder_right.stl', lfs=True)
    n = struct.unpack('<I', stl[80:84])[0]
    tri = np.frombuffer(stl[84:84 + 50 * n], dtype=np.dtype([('n', '<3f4'), ('v', '<9f4'), ('a', '<u2')]))['v']
    tri = tri.reshape(-1, 3, 3)
    fitted = json.loads(git_show(REF, 'configs/robot/camera_holder_spheres.json'))['links']['right_wrist_yaw_link']
    spheres = yaml.safe_load(git_show(REF, 'configs/robot/curobo/unitree_g1_arms_waist.yml'))
    spheres = spheres['kinematics']['collision_spheres']
    palm = np.array([0.0415, -0.003, 0])  # right_hand_palm_joint in the G1's URDF, from the wrist yaw link
    own = [(np.array(s['center']), s['radius']) for s in spheres['right_wrist_yaw_link']]
    own += [(np.array(s['center']) + palm, s['radius']) for s in spheres['right_hand_palm_link']]
    own = [(p[0], p[2], r) for p, r in own if r > 0]
    fit = [(s['center'][0], s['center'][2], s['radius']) for s in fitted]

    # The mesh's outline from the side (x forward, z up): rasterise, close hairline gaps, trace, simplify.
    res, x0, z0, size = 0.00025, -0.01, -0.07, 800
    img = Image.new('L', (size, size), 0)
    draw = ImageDraw.Draw(img)
    for t in tri:
        draw.polygon([((p[0] - x0) / res, (p[2] - z0) / res) for p in t], fill=255)
    m = np.asarray(img.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(3))) > 0
    ys, xs = np.nonzero(m)
    start = (ys.min(), xs[ys == ys.min()].min())
    nb = [(-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1)]
    fg = lambda p: 0 <= p[0] < size and 0 <= p[1] < size and m[p]
    cur, back, trace = start, (start[0], start[1] - 1), [start]
    while True:
        k0 = nb.index((back[0] - cur[0], back[1] - cur[1]))
        for k in range(1, 9):
            q = (cur[0] + nb[(k0 + k) % 8][0], cur[1] + nb[(k0 + k) % 8][1])
            if fg(q):
                back = (cur[0] + nb[(k0 + k - 1) % 8][0], cur[1] + nb[(k0 + k - 1) % 8][1])
                cur = q
                break
        if cur == start:
            break
        trace.append(cur)
    pts = np.array([(x0 + col * res, z0 + row * res) for row, col in trace])

    def simplify(p, eps):
        if len(p) < 3:
            return p
        v, w = p[-1] - p[0], p - p[0]
        d = np.abs(v[0] * w[:, 1] - v[1] * w[:, 0]) / (np.hypot(*v) or 1e-12)
        i = d.argmax()
        if d[i] > eps:
            return np.vstack([simplify(p[:i + 1], eps)[:-1], simplify(p[i:], eps)])
        return np.array([p[0], p[-1]])

    outline = simplify(pts, 0.0004)

    k, xmin, xmax, zmin, zmax = 2400, -0.016, 0.131, -0.048, 0.116
    sx = lambda x: 24 + (x - xmin) * k
    sz = lambda z: 24 + (zmax - z) * k
    w, h = int(sx(xmax) + 250), int(sz(zmin) + 46)
    o = [f'<svg class="holder" viewBox="0 0 {w} {h}" role="img" aria-label="Side view of the right wrist. The camera '
         'holder is a plate that rises above the wrist and bends toward the fingers. Twenty-four spheres cover it. '
         'Beside it, cuRobo’s own spheres for the wrist and the hand.">']
    for x, z, r in own:
        o.append(f'<circle class="sph own" cx="{num(sx(x))}" cy="{num(sz(z))}" r="{num(r * k)}" />')
    poly = ' '.join(f'{num(sx(x))},{num(sz(z))}' for x, z in outline)
    o.append(f'<polygon class="mount" points="{poly}" />')
    for x, z, r in fit:
        o.append(f'<circle class="sph fit" cx="{num(sx(x))}" cy="{num(sz(z))}" r="{num(r * k)}" />')
    o.append(f'<polygon class="mount-line" points="{poly}" />')
    lx = sx(xmax) + 28
    for lines, ty, ax, az, cls in ((['Camera holder'], sz(0.106), sx(0.064), sz(0.104), 'mountk'),
                                   (['Fitted spheres'], sz(0.062), sx(0.0754), sz(0.0696), 'fit'),
                                   (['cuRobo’s own', 'spheres, wrist', 'and hand'], sz(0.004), sx(0.124), sz(-0.026),
                                    'own')):
        o.append(f'<line class="lead" x1="{num(ax)}" y1="{num(az)}" x2="{num(lx - 8)}" y2="{num(ty - 7)}" />')
        o.append(f'<circle class="key {cls}" cx="{num(lx + 8)}" cy="{num(ty - 7)}" r="7" />')
        for i, line in enumerate(lines):
            o.append(f'<text x="{num(lx + 22)}" y="{num(ty + i * 26)}">{line}</text>')
    o.append(f'<line class="arrow" x1="{num(sx(0))}" y1="{num(sz(zmin) + 34)}" x2="{num(sx(0.12))}" '
             f'y2="{num(sz(zmin) + 34)}" />')
    o.append(f'<text class="note" x="{num(sx(0.06))}" y="{num(sz(zmin) + 24)}" text-anchor="middle">toward the '
             'fingers</text>')
    o.append('</svg>')
    return '\n'.join(o)


# ---------- Write them into the page ----------

def replace_svg(page, marker, svgs, indent):
    """Replace the run of <svg> elements that starts with the one containing marker."""
    i = page.rindex('<svg', 0, page.index(marker) + len(marker))
    j = page.index('</svg>', i) + len('</svg>')
    while page[j:].lstrip().startswith(f'<svg class="chart closure'):
        j = page.index('</svg>', j) + len('</svg>')
    new = f'\n{indent}'.join(s.replace('\n', f'\n{indent}') for s in svgs)
    return page[:i] + new + page[j:]


def main():
    page = PAGE.read_text()
    page = replace_svg(page, 'class="chart closure wide-svg"', closure_figures(), ' ' * 6)
    page = replace_svg(page, '<svg class="holder"', [holder_figure()], ' ' * 8)
    w40, w60 = reach_figures()
    page = replace_svg(page, 'waist turned at most 40°', [w40], ' ' * 10)
    page = replace_svg(page, 'waist turned at most 60°', [w60], ' ' * 10)
    PAGE.write_text(page)
    print('wrote', PAGE)


if __name__ == '__main__':
    main()
