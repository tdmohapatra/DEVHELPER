import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

asset_dir = r'd:\WORK ZONE\MY PROJ\DEV HELPER TOOL\DEVHELPER\intro_assets'
preview_dir = r'd:\WORK ZONE\MY PROJ\DEV HELPER TOOL\DEVHELPER\intro_previews'
os.makedirs(preview_dir, exist_ok=True)

# Load fonts
f_impact_xl = ImageFont.truetype(r'C:\Windows\Fonts\impact.ttf', 110)
f_impact_lg = ImageFont.truetype(r'C:\Windows\Fonts\impact.ttf', 82)
f_impact_md = ImageFont.truetype(r'C:\Windows\Fonts\impact.ttf', 62)
f_impact_card = ImageFont.truetype(r'C:\Windows\Fonts\impact.ttf', 50)
f_impact_sm = ImageFont.truetype(r'C:\Windows\Fonts\impact.ttf', 44)
f_segoe_lg = ImageFont.truetype(r'C:\Windows\Fonts\segoeuib.ttf', 36)
f_segoe_md = ImageFont.truetype(r'C:\Windows\Fonts\segoeuib.ttf', 26)
f_segoe_sm = ImageFont.truetype(r'C:\Windows\Fonts\segoeuib.ttf', 20)

# Load sprites
profile_circle = Image.open(os.path.join(asset_dir, 'profile_circle.png')).convert('RGBA')
watermark_alpha = Image.open(os.path.join(asset_dir, 'watermark_alpha.png')).convert('RGBA')
stream_start = Image.open(os.path.join(asset_dir, 'stream_starting.png')).convert('RGBA')
stream_brb = Image.open(os.path.join(asset_dir, 'stream_brb.png')).convert('RGBA')
banner_mascot = Image.open(os.path.join(asset_dir, 'banner_mascot.png')).convert('RGBA')
banner_sub = Image.open(os.path.join(asset_dir, 'banner_sub_crop.png')).convert('RGBA')
ctrl_only = Image.open(os.path.join(asset_dir, 'ctrl_only.png')).convert('RGBA')
mic_only = Image.open(os.path.join(asset_dir, 'mic_only.png')).convert('RGBA')
crown_only = Image.open(os.path.join(asset_dir, 'crown_only.png')).convert('RGBA')
yt_btn = Image.open(os.path.join(asset_dir, 'yt_btn_only.png')).convert('RGBA')

# Background: Rich Cinematic Bokeh Background
raw_banner = Image.open(r'D:\DIGITAL\STREAMING\YOUTUBE\Shaheb Live Neon Gaming Banner.png').convert('RGB')
bg_plate = raw_banner.resize((1920, 1080), Image.Resampling.LANCZOS)
# Heavy Gaussian Blur to create gorgeous cinematic bokeh
bg_plate = bg_plate.filter(ImageFilter.GaussianBlur(35))
# Darken slightly with dark vignette
vignette = Image.new('RGBA', (1920, 1080), (10, 12, 18, 160))
bg_plate = Image.alpha_composite(bg_plate.convert('RGBA'), vignette)

def draw_neon_text(img, text, pos, font, text_color, glow_color, glow_radius=12, align='center'):
    bbox = font.getbbox(text)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    
    if align == 'center':
        x = pos[0] - tw // 2
        y = pos[1] - th // 2
    elif align == 'left':
        x = pos[0]
        y = pos[1]
    else:
        x = pos[0] - tw
        y = pos[1]

    # Glow layer
    pad = glow_radius * 4
    glow_img = Image.new('RGBA', (tw + pad * 2, th + pad * 2), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow_img)
    gx = pad - bbox[0]
    gy = pad - bbox[1]
    
    for r in range(glow_radius, 1, -3):
        gdraw.text((gx, gy), text, font=font, fill=glow_color)
    glow_blurred = glow_img.filter(ImageFilter.GaussianBlur(glow_radius))
    
    img.alpha_composite(glow_blurred, (x - pad, y - pad))
    
    tdraw = ImageDraw.Draw(img)
    tdraw.text((x + 3, y + 4), text, font=font, fill=(0, 0, 0, 220))
    tdraw.text((x, y), text, font=font, fill=text_color)

def feather_horizontal(img, feather_left=0, feather_right=0):
    w, h = img.size
    arr = np.array(img).astype(np.float32)
    alpha = arr[:, :, 3]
    if feather_right > 0:
        start_x = w - feather_right
        ramp = np.linspace(1.0, 0.0, feather_right)
        alpha[:, start_x:] *= ramp
    if feather_left > 0:
        ramp = np.linspace(0.0, 1.0, feather_left)
        alpha[:, :feather_left] *= ramp
    arr[:, :, 3] = np.clip(alpha, 0, 255)
    return Image.fromarray(arr.astype(np.uint8))

def make_cyber_hud_frame(w, h, glow_color=(0, 229, 255, 230)):
    frame = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(frame)
    # Outer thin border
    draw.rounded_rectangle((2, 2, w-3, h-3), radius=16, outline=glow_color, width=2)
    # Corner brackets (thicker accents)
    bw, bh = 40, 40
    # Top-Left
    draw.line([(2, 2), (2 + bw, 2)], fill=glow_color, width=5)
    draw.line([(2, 2), (2, 2 + bh)], fill=glow_color, width=5)
    # Top-Right
    draw.line([(w - 3, 2), (w - 3 - bw, 2)], fill=glow_color, width=5)
    draw.line([(w - 3, 2), (w - 3, 2 + bh)], fill=glow_color, width=5)
    # Bottom-Left
    draw.line([(2, h - 3), (2 + bw, h - 3)], fill=glow_color, width=5)
    draw.line([(2, h - 3), (2, h - 3 - bh)], fill=glow_color, width=5)
    # Bottom-Right
    draw.line([(w - 3, h - 3), (w - 3 - bw, h - 3)], fill=glow_color, width=5)
    draw.line([(w - 3, h - 3), (w - 3, h - 3 - bh)], fill=glow_color, width=5)
    return frame

def create_grid_background(w=1920, h=1080, horizon=540, offset_y=0.0):
    bg = Image.new('RGBA', (w, h), (8, 9, 15, 255))
    draw = ImageDraw.Draw(bg)
    
    horizon_y = int(horizon)
    # Soft horizon glow using filled rectangle with gradient
    for y in range(horizon_y - 160, horizon_y + 160):
        if 0 <= y < h:
            dist = abs(y - horizon_y)
            alpha = max(0, int(90 * (1.0 - dist / 160.0)))
            draw.line([(0, y), (w, y)], fill=(0, 160, 240, 255), width=1)
            
    # Redraw deep dark overlay so it doesn't wash out
    dark_blend = Image.new('RGBA', (w, h), (8, 9, 15, 210))
    bg = Image.alpha_composite(bg, dark_blend)
    draw = ImageDraw.Draw(bg)
    
    cx = w // 2
    for x in range(-w, w * 2, 70):
        draw.line([(cx, horizon_y), (x, h)], fill=(0, 220, 255, 120), width=2)
        
    for i in range(1, 16):
        frac = (i / 16.0) ** 2.2
        y = int(horizon_y + frac * (h - horizon_y) + (offset_y * 10.0) % 25)
        if horizon_y < y < h:
            draw.line([(0, y), (w, y)], fill=(255, 0, 128, int(60 + frac * 140)), width=2)
            
    return bg

def add_floating_particles(img, count=60, seed=42):
    np.random.seed(seed)
    p_layer = Image.new('RGBA', img.size, (0, 0, 0, 0))
    pdraw = ImageDraw.Draw(p_layer)
    w, h = img.size
    for _ in range(count):
        px = np.random.randint(0, w)
        py = np.random.randint(0, h)
        rad = np.random.uniform(2, 6)
        alpha = np.random.randint(80, 230)
        color = (0, 225, 255, alpha) if np.random.rand() > 0.4 else (255, 0, 128, alpha)
        pdraw.ellipse((px - rad, py - rad, px + rad, py + rad), fill=color)
    p_layer = p_layer.filter(ImageFilter.GaussianBlur(1.5))
    return Image.alpha_composite(img, p_layer)

# ----------------- SCENE 1: Tagline & Opening -----------------
def make_scene1():
    img = create_grid_background(1920, 1080)
    
    # Mascot in center background
    p_small = profile_circle.resize((540, 540), Image.Resampling.LANCZOS)
    p_arr = np.array(p_small)
    p_arr[:, :, :3] = (p_arr[:, :, :3] * 0.70).astype(np.uint8)
    p_dark = Image.fromarray(p_arr)
    img.alpha_composite(p_dark, ((1920 - 540) // 2, 90))
    
    # Outer RGB glowing rings
    r_img = Image.new('RGBA', (660, 660), (0, 0, 0, 0))
    r_draw = ImageDraw.Draw(r_img)
    rcx, rcy, rad = 330, 330, 280
    r_draw.ellipse((rcx - rad, rcy - rad, rcx + rad, rcy + rad), outline=(0, 229, 255, 220), width=5)
    r_draw.ellipse((rcx - rad - 10, rcy - rad - 10, rcx + rad + 10, rcy + rad + 10), outline=(255, 0, 128, 160), width=3)
    r_blurred = r_img.filter(ImageFilter.GaussianBlur(3))
    img.alpha_composite(r_blurred, ((1920 - 660) // 2, 30))
    
    # Main Punchy Slogan
    draw_neon_text(img, "APNA GAME. APNA SCENE.", (960, 720), f_impact_xl, (255, 220, 40, 255), (255, 30, 80, 240), glow_radius=20)
    draw_neon_text(img, "WELCOME TO SHAHEB LIVE", (960, 830), f_segoe_lg, (0, 230, 255, 255), (0, 140, 255, 200), glow_radius=10)
    draw_neon_text(img, "GAME  •  REACT  •  REPEAT", (960, 895), f_segoe_md, (255, 255, 255, 230), (255, 0, 128, 180), glow_radius=8)
    
    img = add_floating_particles(img, 70, seed=1)
    img.save(os.path.join(preview_dir, 'preview_scene1.png'))
    print('Scene 1 preview updated')

# ----------------- SCENE 2: Pillar 1 - Unlimited Gaming -----------------
def make_scene2():
    img = bg_plate.copy()
    
    # Left: Mascot in gaming chair with soft feathered right edge
    m_w, m_h = banner_mascot.size
    scale = 960 / m_h
    m_scaled = banner_mascot.resize((int(m_w * scale), 960), Image.Resampling.LANCZOS)
    m_feathered = feather_horizontal(m_scaled, feather_right=180)
    img.alpha_composite(m_feathered, (40, 120))
    
    # Right: Glowing PS controller with glowing hover frame
    c_w, c_h = ctrl_only.size
    c_scale = 1.30
    c_scaled = ctrl_only.resize((int(c_w * c_scale), int(c_h * c_scale)), Image.Resampling.LANCZOS)
    
    # Add neon cyber HUD frame around controller
    ctrl_frame = make_cyber_hud_frame(c_scaled.width + 30, c_scaled.height + 30, (0, 229, 255, 220))
    cx_pos, cy_pos = 1240, 210
    img.alpha_composite(ctrl_frame, (cx_pos - 15, cy_pos - 15))
    img.alpha_composite(c_scaled, (cx_pos, cy_pos))
    
    # Typography
    draw_neon_text(img, "UNLIMITED GAMING", (1240, 650), f_impact_lg, (0, 240, 255, 255), (0, 100, 255, 255), glow_radius=18)
    
    pill_img = Image.new('RGBA', (760, 75), (15, 18, 30, 220))
    pdraw = ImageDraw.Draw(pill_img)
    pdraw.rounded_rectangle((0, 0, 760, 75), radius=37, outline=(0, 229, 255, 200), width=3)
    img.alpha_composite(pill_img, (860, 735))
    draw_neon_text(img, "CLUTCH MOMENTS  •  EPIC PLAYS  •  PRO STRATS", (1240, 772), f_segoe_md, (255, 255, 255, 255), (0, 229, 255, 160), glow_radius=6)
    
    img = add_floating_particles(img, 60, seed=2)
    img.save(os.path.join(preview_dir, 'preview_scene2.png'))
    print('Scene 2 preview updated')

# ----------------- SCENE 3: Pillar 2 - Savage Reactions -----------------
def make_scene3():
    img = bg_plate.copy()
    
    # Left: Mascot thumbs-up (from stream_brb)
    brb_mascot = stream_brb.crop((0, 0, 480, 473))
    scale = 920 / 473
    bm_scaled = brb_mascot.resize((int(480 * scale), 920), Image.Resampling.LANCZOS)
    bm_feathered = feather_horizontal(bm_scaled, feather_right=160)
    img.alpha_composite(bm_feathered, (60, 140))
    
    # Right: Studio Condenser Microphone inside cyber HUD frame
    m_w, m_h = mic_only.size
    m_scale = 1.35
    m_scaled = mic_only.resize((int(m_w * m_scale), int(m_h * m_scale)), Image.Resampling.LANCZOS)
    
    mic_frame = make_cyber_hud_frame(m_scaled.width + 30, m_scaled.height + 30, (255, 0, 128, 220))
    mx_pos, my_pos = 1320, 200
    img.alpha_composite(mic_frame, (mx_pos - 15, my_pos - 15))
    img.alpha_composite(m_scaled, (mx_pos, my_pos))
    
    # Center/Right Typography
    draw_neon_text(img, "SAVAGE REACTIONS", (1240, 650), f_impact_lg, (255, 210, 40, 255), (255, 40, 80, 255), glow_radius=18)
    
    pill_img = Image.new('RGBA', (780, 75), (25, 15, 25, 220))
    pdraw = ImageDraw.Draw(pill_img)
    pdraw.rounded_rectangle((0, 0, 780, 75), radius=37, outline=(255, 0, 128, 200), width=3)
    img.alpha_composite(pill_img, (850, 735))
    draw_neon_text(img, "HILARIOUS MEMES  •  SAVAGE CLIPS  •  NON-STOP FUN", (1240, 772), f_segoe_md, (255, 255, 255, 255), (255, 0, 128, 160), glow_radius=6)
    
    img = add_floating_particles(img, 60, seed=3)
    img.save(os.path.join(preview_dir, 'preview_scene3.png'))
    print('Scene 3 preview updated')

# ----------------- SCENE 4: Pillar 3 - Live Streams -----------------
def make_scene4():
    img = bg_plate.copy()
    
    # Center-left: Starting Screen in sleek cyber HUD frame
    st_w, st_h = stream_start.size
    scale = 600 / st_h
    st_scaled = stream_start.resize((int(st_w * scale), 600), Image.Resampling.LANCZOS)
    
    hud_frame = make_cyber_hud_frame(st_scaled.width + 24, st_scaled.height + 24, (0, 229, 255, 240))
    img.alpha_composite(hud_frame, (108, 188))
    img.alpha_composite(st_scaled, (120, 200))
    
    # Right Side Live Hub Typography
    draw_neon_text(img, "LIVE STREAMING", (1480, 240), f_impact_lg, (255, 60, 70, 255), (255, 0, 50, 255), glow_radius=18)
    
    # Live pill badge with bright red glowing dot
    live_badge = Image.new('RGBA', (280, 56), (220, 20, 40, 230))
    lb_draw = ImageDraw.Draw(live_badge)
    lb_draw.rounded_rectangle((0, 0, 279, 55), radius=28, outline=(255, 255, 255, 220), width=2)
    # Bright glowing white/red dot
    lb_draw.ellipse((22, 17, 38, 33), fill=(255, 255, 255, 255))
    lb_draw.text((54, 13), "STREAMING LIVE", font=f_segoe_md, fill=(255, 255, 255, 255))
    img.alpha_composite(live_badge, (1340, 330))
    
    # Live session card (without day schedule)
    sched_card = Image.new('RGBA', (620, 160), (14, 18, 32, 230))
    sc_draw = ImageDraw.Draw(sched_card)
    sc_draw.rounded_rectangle((0, 0, 619, 159), radius=20, outline=(255, 200, 0, 220), width=3)
    sc_draw.text((30, 20), "LIVE STREAM SESSIONS", font=f_segoe_md, fill=(255, 210, 40, 255))
    sc_draw.text((30, 66), "APNA SCENE  •  APNA TIME", font=f_impact_card, fill=(255, 255, 255, 255))
    sc_draw.text((30, 122), "JOIN THE CHAT & NEVER MISS OUT!", font=f_segoe_sm, fill=(0, 229, 255, 230))
    img.alpha_composite(sched_card, (1210, 420))
    
    draw_neon_text(img, "JOIN THE MADNESS & CHAT!", (1480, 640), f_segoe_lg, (255, 255, 255, 255), (0, 229, 255, 200), glow_radius=8)
    
    img = add_floating_particles(img, 60, seed=4)
    img.save(os.path.join(preview_dir, 'preview_scene4.png'))
    print('Scene 4 preview updated')

# ----------------- SCENE 5: The Drop - Master Logo Reveal -----------------
def make_scene5():
    img = bg_plate.copy()
    
    # Shockwave ring
    s_layer = Image.new('RGBA', (1920, 1080), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(s_layer)
    cx, cy = 960, 450
    for r in range(480, 520, 6):
        alpha = int(140 * (1.0 - abs(r - 500) / 20.0))
        sdraw.ellipse((cx - r, cy - r, cx + r, cy + r), outline=(0, 229, 255, alpha), width=5)
    s_layer = s_layer.filter(ImageFilter.GaussianBlur(6))
    img = Image.alpha_composite(img, s_layer)
    
    # Profile Circle Mascot
    p_size = 720
    p_scaled = profile_circle.resize((p_size, p_size), Image.Resampling.LANCZOS)
    
    # Outer RGB neon ring
    ring_img = Image.new('RGBA', (p_size + 80, p_size + 80), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(ring_img)
    rcx, rcy = (p_size + 80) // 2, (p_size + 80) // 2
    r_rad = p_size // 2 + 10
    rdraw.ellipse((rcx - r_rad, rcy - r_rad, rcx + r_rad, rcy + r_rad), outline=(0, 229, 255, 255), width=6)
    rdraw.ellipse((rcx - r_rad - 8, rcy - r_rad - 8, rcx + r_rad + 8, rcy + r_rad + 8), outline=(255, 0, 128, 220), width=4)
    ring_blurred = ring_img.filter(ImageFilter.GaussianBlur(4))
    
    px = (1920 - p_size) // 2
    py = 80
    img.alpha_composite(ring_blurred, (px - 40, py - 40))
    img.alpha_composite(p_scaled, (px, py))
    
    # Specular Light Sweep / Flare across Crown
    flare_layer = Image.new('RGBA', (1920, 1080), (0, 0, 0, 0))
    fdraw = ImageDraw.Draw(flare_layer)
    fdraw.line([(880, 60), (1040, 220)], fill=(255, 255, 255, 240), width=8)
    fdraw.line([(895, 45), (1055, 205)], fill=(255, 230, 100, 180), width=20)
    flare_layer = flare_layer.filter(ImageFilter.GaussianBlur(8))
    img = Image.alpha_composite(img, flare_layer)
    
    # Slogan Under Logo
    draw_neon_text(img, "APNA GAME, APNA SCENE!", (960, 870), f_impact_lg, (255, 215, 30, 255), (255, 30, 80, 240), glow_radius=18)
    draw_neon_text(img, "GAMING  •  REACTIONS  •  ENTERTAINMENT", (960, 950), f_segoe_lg, (0, 230, 255, 255), (0, 140, 255, 200), glow_radius=10)
    
    img = add_floating_particles(img, 80, seed=5)
    img.save(os.path.join(preview_dir, 'preview_scene5.png'))
    print('Scene 5 preview updated')

# ----------------- SCENE 6: Outro - Subscribe Action & Motto -----------------
def make_scene6():
    img = bg_plate.copy()
    
    # Upper-Center: Master Watermark Logo
    wm_w, wm_h = watermark_alpha.size
    wm_scale = 1150 / wm_w
    wm_scaled = watermark_alpha.resize((int(wm_w * wm_scale), int(wm_h * wm_scale)), Image.Resampling.LANCZOS)
    img.alpha_composite(wm_scaled, ((1920 - wm_scaled.width) // 2, 60))
    
    # Kinetic Golden Motto
    draw_neon_text(img, "GAME. REACT. REPEAT.", (960, 540), f_impact_xl, (255, 220, 30, 255), (255, 0, 100, 255), glow_radius=20)
    
    # Subscribe Card
    sub_w, sub_h = banner_sub.size
    sub_scale = 1.30
    sub_scaled = banner_sub.resize((int(sub_w * sub_scale), int(sub_h * sub_scale)), Image.Resampling.LANCZOS)
    
    sub_box = Image.new('RGBA', (sub_scaled.width + 40, sub_scaled.height + 40), (0, 0, 0, 0))
    sb_draw = ImageDraw.Draw(sub_box)
    sb_draw.rounded_rectangle((10, 10, sub_scaled.width + 30, sub_scaled.height + 30), radius=25, fill=(0, 0, 0, 190))
    sub_box = sub_box.filter(ImageFilter.GaussianBlur(8))
    
    sx = (1920 - sub_scaled.width) // 2
    sy = 660
    img.alpha_composite(sub_box, (sx - 20, sy - 20))
    img.alpha_composite(sub_scaled, (sx, sy))
    
    # Bell ripple and cursor
    bx = sx + int(sub_scaled.width * 0.16)
    by = sy + sub_scaled.height // 2
    
    r_layer = Image.new('RGBA', (1920, 1080), (0, 0, 0, 0))
    r_draw = ImageDraw.Draw(r_layer)
    for rad in [28, 48, 68]:
        r_draw.ellipse((bx - rad, by - rad, bx + rad, by + rad), outline=(255, 220, 0, 180), width=3)
    r_layer = r_layer.filter(ImageFilter.GaussianBlur(3))
    img = Image.alpha_composite(img, r_layer)
    
    p_cursor = Image.new('RGBA', (60, 60), (0, 0, 0, 0))
    cdraw = ImageDraw.Draw(p_cursor)
    cdraw.polygon([(10, 10), (10, 48), (24, 38), (34, 54), (44, 48), (32, 34), (46, 32)], fill=(255, 255, 255, 255), outline=(0, 229, 255, 255))
    img.alpha_composite(p_cursor, (bx + 15, by + 10))
    
    draw_neon_text(img, "HIT SUBSCRIBE  •  TURN ON NOTIFICATIONS  •  JOIN THE SQUAD!", (960, 920), f_segoe_lg, (0, 240, 255, 255), (0, 140, 255, 200), glow_radius=10)
    
    img = add_floating_particles(img, 70, seed=6)
    img.save(os.path.join(preview_dir, 'preview_scene6.png'))
    print('Scene 6 preview updated')

make_scene1()
make_scene2()
make_scene3()
make_scene4()
make_scene5()
make_scene6()
print('All previews updated successfully!')
