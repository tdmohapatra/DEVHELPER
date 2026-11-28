import os
import sys
import math
import time
import subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

print("Initializing SHAHEB LIVE Intro Video Renderer...")

# Directories & Paths
workspace = r"d:\WORK ZONE\MY PROJ\DEV HELPER TOOL\DEVHELPER"
asset_dir = os.path.join(workspace, "intro_assets")
output_mp4 = os.path.join(workspace, "SHAHEB_LIVE_INTRO.mp4")
audio_path = os.path.join(asset_dir, "intro_audio.wav")
ffmpeg_exe = r"C:\Users\tmoha\AppData\Local\Programs\Python\Python311\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"

# Video Configuration
WIDTH = 1920
HEIGHT = 1080
FPS = 60
DURATION = 12.0
TOTAL_FRAMES = int(FPS * DURATION) # 720 frames

print(f"Target: {WIDTH}x{HEIGHT} @ {FPS} FPS, {TOTAL_FRAMES} frames ({DURATION}s)")

# Load Fonts
f_impact_xl = ImageFont.truetype(r"C:\Windows\Fonts\impact.ttf", 110)
f_impact_lg = ImageFont.truetype(r"C:\Windows\Fonts\impact.ttf", 82)
f_impact_md = ImageFont.truetype(r"C:\Windows\Fonts\impact.ttf", 62)
f_impact_card = ImageFont.truetype(r"C:\Windows\Fonts\impact.ttf", 50)
f_impact_sm = ImageFont.truetype(r"C:\Windows\Fonts\impact.ttf", 44)
f_segoe_xl = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 48)
f_segoe_lg = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 36)
f_segoe_md = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 26)
f_segoe_sm = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", 20)

# Load Sprites
profile_circle = Image.open(os.path.join(asset_dir, "profile_circle.png")).convert("RGBA")
watermark_alpha = Image.open(os.path.join(asset_dir, "watermark_alpha.png")).convert("RGBA")
stream_start = Image.open(os.path.join(asset_dir, "stream_starting.png")).convert("RGBA")
stream_brb = Image.open(os.path.join(asset_dir, "stream_brb.png")).convert("RGBA")
banner_mascot = Image.open(os.path.join(asset_dir, "banner_mascot.png")).convert("RGBA")
banner_sub = Image.open(os.path.join(asset_dir, "banner_sub_crop.png")).convert("RGBA")
ctrl_only = Image.open(os.path.join(asset_dir, "ctrl_only.png")).convert("RGBA")
mic_only = Image.open(os.path.join(asset_dir, "mic_only.png")).convert("RGBA")
crown_only = Image.open(os.path.join(asset_dir, "crown_only.png")).convert("RGBA")

# Pre-render Background Plate
raw_banner = Image.open(r"D:\DIGITAL\STREAMING\YOUTUBE\Shaheb Live Neon Gaming Banner.png").convert("RGB")
bg_plate = raw_banner.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
bg_plate = bg_plate.filter(ImageFilter.GaussianBlur(35))
vignette = Image.new("RGBA", (WIDTH, HEIGHT), (10, 12, 18, 160))
bg_plate = Image.alpha_composite(bg_plate.convert("RGBA"), vignette)

# Helper Easing Functions
def ease_out_cubic(x):
    return 1.0 - math.pow(1.0 - max(0.0, min(1.0, x)), 3.0)

def ease_in_cubic(x):
    cx = max(0.0, min(1.0, x))
    return cx * cx * cx

def ease_out_back(x, c1=1.70158):
    c3 = c1 + 1.0
    cx = max(0.0, min(1.0, x)) - 1.0
    return 1.0 + c3 * math.pow(cx, 3.0) + c1 * math.pow(cx, 2.0)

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
    frame = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(frame)
    draw.rounded_rectangle((2, 2, w-3, h-3), radius=16, outline=glow_color, width=2)
    bw, bh = 40, 40
    draw.line([(2, 2), (2 + bw, 2)], fill=glow_color, width=5)
    draw.line([(2, 2), (2, 2 + bh)], fill=glow_color, width=5)
    draw.line([(w - 3, 2), (w - 3 - bw, 2)], fill=glow_color, width=5)
    draw.line([(w - 3, 2), (w - 3, 2 + bh)], fill=glow_color, width=5)
    draw.line([(2, h - 3), (2 + bw, h - 3)], fill=glow_color, width=5)
    draw.line([(2, h - 3), (2, h - 3 - bh)], fill=glow_color, width=5)
    draw.line([(w - 3, h - 3), (w - 3 - bw, h - 3)], fill=glow_color, width=5)
    draw.line([(w - 3, h - 3), (w - 3, h - 3 - bh)], fill=glow_color, width=5)
    return frame

# Fast Neon Text Renderer with cache for static texts
_neon_cache = {}
def get_neon_text(text, font, text_color, glow_color, glow_radius=12):
    key = (text, font.size, text_color, glow_color, glow_radius)
    if key in _neon_cache:
        return _neon_cache[key]
    bbox = font.getbbox(text)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    pad = glow_radius * 4
    txt_img = Image.new("RGBA", (tw + pad * 2, th + pad * 2), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(txt_img)
    gx = pad - bbox[0]
    gy = pad - bbox[1]
    for r in range(glow_radius, 1, -3):
        gdraw.text((gx, gy), text, font=font, fill=glow_color)
    glow_blurred = txt_img.filter(ImageFilter.GaussianBlur(glow_radius))
    tdraw = ImageDraw.Draw(glow_blurred)
    tdraw.text((gx + 3, gy + 4), text, font=font, fill=(0, 0, 0, 220))
    tdraw.text((gx, gy), text, font=font, fill=text_color)
    res = (glow_blurred, pad, bbox[0], bbox[1], tw, th)
    _neon_cache[key] = res
    return res

def draw_cached_neon_text(target_img, text, pos, font, text_color, glow_color, glow_radius=12, align="center", opacity=1.0):
    if opacity <= 0.0:
        return
    neon_img, pad, bx, by, tw, th = get_neon_text(text, font, text_color, glow_color, glow_radius)
    if align == "center":
        x = pos[0] - tw // 2
        y = pos[1] - th // 2
    elif align == "left":
        x = pos[0]
        y = pos[1]
    else:
        x = pos[0] - tw
        y = pos[1]
    dest_pos = (x - pad + bx, y - pad + by)
    if opacity >= 0.99:
        target_img.alpha_composite(neon_img, dest_pos)
    else:
        arr = np.array(neon_img).astype(np.float32)
        arr[:, :, 3] *= opacity
        mod_img = Image.fromarray(arr.astype(np.uint8))
        target_img.alpha_composite(mod_img, dest_pos)

# Floating Particles Pre-calculation
np.random.seed(42)
PARTICLE_COUNT = 80
particles_x = np.random.uniform(0, WIDTH, PARTICLE_COUNT)
particles_y = np.random.uniform(0, HEIGHT, PARTICLE_COUNT)
particles_spd = np.random.uniform(0.6, 2.2, PARTICLE_COUNT)
particles_rad = np.random.uniform(2.0, 5.0, PARTICLE_COUNT)
particles_col = np.random.choice([0, 1], PARTICLE_COUNT, p=[0.6, 0.4])

def render_particles(img, t):
    p_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    pdraw = ImageDraw.Draw(p_layer)
    for i in range(PARTICLE_COUNT):
        cur_y = (particles_y[i] - t * 40.0 * particles_spd[i]) % HEIGHT
        cur_x = (particles_x[i] + math.sin(t * 1.5 + i) * 15.0) % WIDTH
        r = particles_rad[i]
        alpha = int(120 + 80 * math.sin(t * 3.0 + i))
        color = (0, 229, 255, alpha) if particles_col[i] == 0 else (255, 0, 128, alpha)
        pdraw.ellipse((cur_x - r, cur_y - r, cur_x + r, cur_y + r), fill=color)
    p_blurred = p_layer.filter(ImageFilter.GaussianBlur(1.5))
    img.alpha_composite(p_blurred, (0, 0))

# Pre-prepared Assets
# 1. Mascot Feathered for Scene 2
m_w, m_h = banner_mascot.size
scale_s2 = 960 / m_h
mascot_s2 = banner_mascot.resize((int(m_w * scale_s2), 960), Image.Resampling.LANCZOS)
mascot_s2_feathered = feather_horizontal(mascot_s2, feather_right=180)

# 2. Controller & HUD Frame for Scene 2
c_w, c_h = ctrl_only.size
c_scale = 1.30
ctrl_s2 = ctrl_only.resize((int(c_w * c_scale), int(c_h * c_scale)), Image.Resampling.LANCZOS)
ctrl_hud_s2 = make_cyber_hud_frame(ctrl_s2.width + 30, ctrl_s2.height + 30, (0, 229, 255, 220))

# 3. Pill for Scene 2
pill_s2 = Image.new("RGBA", (760, 75), (15, 18, 30, 220))
p2_draw = ImageDraw.Draw(pill_s2)
p2_draw.rounded_rectangle((0, 0, 760, 75), radius=37, outline=(0, 229, 255, 200), width=3)

# 4. Mascot Thumbs-up for Scene 3
brb_mascot = stream_brb.crop((0, 0, 480, 473))
scale_s3 = 920 / 473
mascot_s3 = brb_mascot.resize((int(480 * scale_s3), 920), Image.Resampling.LANCZOS)
mascot_s3_feathered = feather_horizontal(mascot_s3, feather_right=160)

# 5. Mic & HUD Frame for Scene 3
m_w, m_h = mic_only.size
m_scale = 1.35
mic_s3 = mic_only.resize((int(m_w * m_scale), int(m_h * m_scale)), Image.Resampling.LANCZOS)
mic_hud_s3 = make_cyber_hud_frame(mic_s3.width + 30, mic_s3.height + 30, (255, 0, 128, 220))

# 6. Pill for Scene 3
pill_s3 = Image.new("RGBA", (780, 75), (25, 15, 25, 220))
p3_draw = ImageDraw.Draw(pill_s3)
p3_draw.rounded_rectangle((0, 0, 780, 75), radius=37, outline=(255, 0, 128, 200), width=3)

# 7. Scene 4 Assets
st_w, st_h = stream_start.size
scale_s4 = 600 / st_h
stream_s4 = stream_start.resize((int(st_w * scale_s4), 600), Image.Resampling.LANCZOS)
hud_s4 = make_cyber_hud_frame(stream_s4.width + 24, stream_s4.height + 24, (0, 229, 255, 240))

sched_card = Image.new("RGBA", (620, 160), (14, 18, 32, 230))
sc_draw = ImageDraw.Draw(sched_card)
sc_draw.rounded_rectangle((0, 0, 619, 159), radius=20, outline=(255, 200, 0, 220), width=3)
sc_draw.text((30, 20), "LIVE STREAM SESSIONS", font=f_segoe_md, fill=(255, 210, 40, 255))
sc_draw.text((30, 66), "APNA SCENE  •  APNA TIME", font=f_impact_card, fill=(255, 255, 255, 255))
sc_draw.text((30, 122), "JOIN THE CHAT & NEVER MISS OUT!", font=f_segoe_sm, fill=(0, 229, 255, 230))

# 8. Scene 5 Assets
p_size = 720
profile_s5 = profile_circle.resize((p_size, p_size), Image.Resampling.LANCZOS)

# 9. Scene 6 Assets
wm_w, wm_h = watermark_alpha.size
wm_scale = 1150 / wm_w
watermark_s6 = watermark_alpha.resize((int(wm_w * wm_scale), int(wm_h * wm_scale)), Image.Resampling.LANCZOS)

sub_w, sub_h = banner_sub.size
sub_scale = 1.30
sub_s6 = banner_sub.resize((int(sub_w * sub_scale), int(sub_h * sub_scale)), Image.Resampling.LANCZOS)

sub_box_s6 = Image.new("RGBA", (sub_s6.width + 40, sub_s6.height + 40), (0, 0, 0, 0))
sb_draw = ImageDraw.Draw(sub_box_s6)
sb_draw.rounded_rectangle((10, 10, sub_s6.width + 30, sub_s6.height + 30), radius=25, fill=(0, 0, 0, 190))
sub_box_s6 = sub_box_s6.filter(ImageFilter.GaussianBlur(8))

cursor_icon = Image.new("RGBA", (60, 60), (0, 0, 0, 0))
cdraw = ImageDraw.Draw(cursor_icon)
cdraw.polygon([(10, 10), (10, 48), (24, 38), (34, 54), (44, 48), (32, 34), (46, 32)], fill=(255, 255, 255, 255), outline=(0, 229, 255, 255))

print("Assets and cached components ready.")

# Main Frame Generation Function
def render_frame(frame_idx):
    t = frame_idx / FPS # seconds

    # Canvas
    img = bg_plate.copy()

    # =========================================================================
    # SCENE 1: 0.0s - 2.5s (Frames 0 - 149) - Opening & Cyberpunk Grid
    # =========================================================================
    if t < 2.5:
        # Cyber grid background
        grid_bg = Image.new("RGBA", (WIDTH, HEIGHT), (8, 9, 15, 255))
        gdraw = ImageDraw.Draw(grid_bg)
        horizon_y = 540
        for y in range(horizon_y - 140, horizon_y + 140):
            if 0 <= y < HEIGHT:
                dist = abs(y - horizon_y)
                alpha = max(0, int(90 * (1.0 - dist / 140.0)))
                gdraw.line([(0, y), (WIDTH, y)], fill=(0, 160, 240, 255), width=1)
        dark_blend = Image.new("RGBA", (WIDTH, HEIGHT), (8, 9, 15, 210))
        grid_bg = Image.alpha_composite(grid_bg, dark_blend)
        gdraw = ImageDraw.Draw(grid_bg)
        
        # Perspective grid lines radiating from center
        cx = WIDTH // 2
        for x in range(-WIDTH, WIDTH * 2, 70):
            gdraw.line([(cx, horizon_y), (x, HEIGHT)], fill=(0, 220, 255, 120), width=2)
            
        # Scrolling floor lines
        offset_y = (t * 8.0) % 1.0
        for i in range(1, 16):
            frac = ((i + offset_y) / 16.0) ** 2.2
            y = int(horizon_y + frac * (HEIGHT - horizon_y))
            if horizon_y < y < HEIGHT:
                gdraw.line([(0, y), (WIDTH, y)], fill=(255, 0, 128, int(60 + frac * 140)), width=2)
                
        img = grid_bg

        # Mascot in center background with breathing pulse
        p_scale = 1.0 + 0.03 * math.sin(t * 3.0)
        p_cur_size = int(540 * p_scale)
        p_scaled = profile_circle.resize((p_cur_size, p_cur_size), Image.Resampling.LANCZOS)
        p_arr = np.array(p_scaled)
        p_arr[:, :, :3] = (p_arr[:, :, :3] * 0.75).astype(np.uint8)
        # Fade in
        fade_m = min(1.0, t / 0.6)
        p_arr[:, :, 3] = (p_arr[:, :, 3] * fade_m).astype(np.uint8)
        p_dark = Image.fromarray(p_arr)
        img.alpha_composite(p_dark, ((WIDTH - p_cur_size) // 2, 90 - (p_cur_size - 540) // 2))

        # Rotating RGB Neon rings around mascot
        ring_rot = Image.new("RGBA", (660, 660), (0, 0, 0, 0))
        rdraw = ImageDraw.Draw(ring_rot)
        rcx, rcy, rad = 330, 330, int(280 + math.sin(t * 4.0) * 6)
        rdraw.ellipse((rcx - rad, rcy - rad, rcx + rad, rcy + rad), outline=(0, 229, 255, int(220 * fade_m)), width=5)
        rdraw.ellipse((rcx - rad - 10, rcy - rad - 10, rcx + rad + 10, rcy + rad + 10), outline=(255, 0, 128, int(160 * fade_m)), width=3)
        ring_rot = ring_rot.filter(ImageFilter.GaussianBlur(3))
        img.alpha_composite(ring_rot, ((WIDTH - 660) // 2, 30))

        # Kinetic Punchy Title: "APNA GAME. APNA SCENE."
        # Spring scale in between 0.4s and 0.8s
        if t >= 0.4:
            s_prog = min(1.0, (t - 0.4) / 0.4)
            s_scale = ease_out_back(s_prog)
            op = min(1.0, (t - 0.4) / 0.25)
            # Center at (960, 720)
            draw_cached_neon_text(img, "APNA GAME. APNA SCENE.", (960, 720), f_impact_xl, (255, 220, 40, 255), (255, 30, 80, 240), glow_radius=20, opacity=op)

        # "WELCOME TO SHAHEB LIVE"
        if t >= 0.8:
            w_op = min(1.0, (t - 0.8) / 0.3)
            w_y = int(850 - ease_out_cubic(min(1.0, (t - 0.8) / 0.4)) * 20)
            draw_cached_neon_text(img, "WELCOME TO SHAHEB LIVE", (960, w_y), f_segoe_lg, (0, 230, 255, 255), (0, 140, 255, 200), glow_radius=10, opacity=w_op)

        # "GAME • REACT • REPEAT"
        if t >= 1.2:
            g_op = min(1.0, (t - 1.2) / 0.3)
            draw_cached_neon_text(img, "GAME  •  REACT  •  REPEAT", (960, 895), f_segoe_md, (255, 255, 255, 230), (255, 0, 128, 180), glow_radius=8, opacity=g_op)

        # Initial Fade-in from Black (0.0 to 0.4s)
        if t < 0.4:
            black_op = int(255 * (1.0 - t / 0.4))
            black_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, black_op))
            img = Image.alpha_composite(img, black_layer)

        # Scene 1 to Scene 2 Glitch / White Flash Transition (2.35s to 2.5s)
        if t >= 2.35:
            flash_op = int(220 * ((t - 2.35) / 0.15))
            flash_layer = Image.new("RGBA", (WIDTH, HEIGHT), (255, 255, 255, flash_op))
            img = Image.alpha_composite(img, flash_layer)

    # =========================================================================
    # SCENE 2: 2.5s - 3.8s (Frames 150 - 227) - Pillar 1: UNLIMITED GAMING
    # =========================================================================
    elif t < 3.8:
        lt = t - 2.5 # local time [0.0 to 1.3]

        # Mascot slides in from left
        slide_m = ease_out_back(min(1.0, lt / 0.45))
        mx = int(-400 + slide_m * 440) # slides to x=40
        my = int(120 + math.sin(lt * 4.0) * 5)
        img.alpha_composite(mascot_s2_feathered, (mx, my))

        # Controller inside Cyber HUD frame slides in from right
        slide_c = ease_out_back(min(1.0, lt / 0.48))
        cx_pos = int(1700 - slide_c * 460) # slides to x=1240
        cy_pos = int(210 + math.sin(lt * 6.0) * 8)
        img.alpha_composite(ctrl_hud_s2, (cx_pos - 15, cy_pos - 15))
        img.alpha_composite(ctrl_s2, (cx_pos, cy_pos))

        # Typography
        if lt >= 0.15:
            txt_op = min(1.0, (lt - 0.15) / 0.25)
            ty = int(670 - ease_out_cubic(min(1.0, (lt - 0.15) / 0.35)) * 20)
            draw_cached_neon_text(img, "UNLIMITED GAMING", (1240, ty), f_impact_lg, (0, 240, 255, 255), (0, 100, 255, 255), glow_radius=18, opacity=txt_op)

        # Pill badge
        if lt >= 0.3:
            pill_op = min(1.0, (lt - 0.3) / 0.25)
            px = int(960 - ease_out_cubic(min(1.0, (lt - 0.3) / 0.35)) * 100)
            if pill_op >= 0.99:
                img.alpha_composite(pill_s2, (px, 735))
            else:
                arr = np.array(pill_s2).astype(np.float32)
                arr[:, :, 3] *= pill_op
                img.alpha_composite(Image.fromarray(arr.astype(np.uint8)), (px, 735))
            draw_cached_neon_text(img, "CLUTCH MOMENTS  •  EPIC PLAYS  •  PRO STRATS", (px + 380, 772), f_segoe_md, (255, 255, 255, 255), (0, 229, 255, 160), glow_radius=6, opacity=pill_op)

        # Transition flash into Scene 3 (3.7s - 3.8s)
        if lt >= 1.2:
            flash_op = int(180 * ((lt - 1.2) / 0.1))
            flash_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 229, 255, flash_op))
            img = Image.alpha_composite(img, flash_layer)

    # =========================================================================
    # SCENE 3: 3.8s - 5.1s (Frames 228 - 305) - Pillar 2: SAVAGE REACTIONS
    # =========================================================================
    elif t < 5.1:
        lt = t - 3.8 # local time [0.0 to 1.3]

        # Thumbs-up Mascot slides in from left
        slide_m = ease_out_back(min(1.0, lt / 0.45))
        mx = int(-400 + slide_m * 460) # slides to x=60
        my = int(140 + math.sin(lt * 6.0) * 5)
        img.alpha_composite(mascot_s3_feathered, (mx, my))

        # Microphone in HUD frame slides in from right
        slide_mic = ease_out_back(min(1.0, lt / 0.48))
        mx_pos = int(1750 - slide_mic * 430) # slides to x=1320
        my_pos = int(200 + math.cos(lt * 5.0) * 7)
        img.alpha_composite(mic_hud_s3, (mx_pos - 15, my_pos - 15))
        img.alpha_composite(mic_s3, (mx_pos, my_pos))

        # Soundwave ripple rings from microphone grille
        if lt >= 0.4:
            s_wave = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
            sw_draw = ImageDraw.Draw(s_wave)
            mic_center = (mx_pos + mic_s3.width // 2, my_pos + int(mic_s3.height * 0.35))
            for ring_i in range(3):
                wave_t = (lt * 2.5 + ring_i * 0.33) % 1.0
                r_rad = int(30 + wave_t * 120)
                r_alpha = int(180 * (1.0 - wave_t))
                sw_draw.ellipse((mic_center[0] - r_rad, mic_center[1] - r_rad, mic_center[0] + r_rad, mic_center[1] + r_rad), outline=(255, 0, 128, r_alpha), width=3)
            s_wave = s_wave.filter(ImageFilter.GaussianBlur(3))
            img = Image.alpha_composite(img, s_wave)

        # Typography
        if lt >= 0.15:
            txt_op = min(1.0, (lt - 0.15) / 0.25)
            ty = int(670 - ease_out_cubic(min(1.0, (lt - 0.15) / 0.35)) * 20)
            draw_cached_neon_text(img, "SAVAGE REACTIONS", (1240, ty), f_impact_lg, (255, 210, 40, 255), (255, 40, 80, 255), glow_radius=18, opacity=txt_op)

        # Pill badge
        if lt >= 0.3:
            pill_op = min(1.0, (lt - 0.3) / 0.25)
            px = int(950 - ease_out_cubic(min(1.0, (lt - 0.3) / 0.35)) * 100)
            if pill_op >= 0.99:
                img.alpha_composite(pill_s3, (px, 735))
            else:
                arr = np.array(pill_s3).astype(np.float32)
                arr[:, :, 3] *= pill_op
                img.alpha_composite(Image.fromarray(arr.astype(np.uint8)), (px, 735))
            draw_cached_neon_text(img, "HILARIOUS MEMES  •  SAVAGE CLIPS  •  NON-STOP FUN", (px + 390, 772), f_segoe_md, (255, 255, 255, 255), (255, 0, 128, 160), glow_radius=6, opacity=pill_op)

        # Transition into Scene 4 (5.0s - 5.1s)
        if lt >= 1.2:
            flash_op = int(200 * ((lt - 1.2) / 0.1))
            flash_layer = Image.new("RGBA", (WIDTH, HEIGHT), (255, 30, 80, flash_op))
            img = Image.alpha_composite(img, flash_layer)

    # =========================================================================
    # SCENE 4: 5.1s - 6.5s (Frames 306 - 389) - Pillar 3: LIVE STREAMING
    # =========================================================================
    elif t < 6.5:
        lt = t - 5.1 # local time [0.0 to 1.4]

        # Screen Jitter as tension builds towards the drop!
        shake_x, shake_y = 0, 0
        if lt >= 1.0: # 6.1s to 6.5s
            shake_mag = ((lt - 1.0) / 0.4) * 7.0
            shake_x = int(math.sin(lt * 55.0) * shake_mag)
            shake_y = int(math.cos(lt * 40.0) * shake_mag)

        # Starting Screen in Cyber HUD frame slides in from bottom-left
        slide_st = ease_out_back(min(1.0, lt / 0.5))
        sx_pos = int(-400 + slide_st * 520) + shake_x # settles at 120
        sy_pos = 200 + shake_y
        img.alpha_composite(hud_s4, (sx_pos - 12, sy_pos - 12))
        img.alpha_composite(stream_s4, (sx_pos, sy_pos))

        # Typography
        if lt >= 0.15:
            txt_op = min(1.0, (lt - 0.15) / 0.25)
            draw_cached_neon_text(img, "LIVE STREAMING", (1480 + shake_x, 240 + shake_y), f_impact_lg, (255, 60, 70, 255), (255, 0, 50, 255), glow_radius=18, opacity=txt_op)

        # LIVE badge with pulsing bright red / white dot
        if lt >= 0.25:
            lb_op = min(1.0, (lt - 0.25) / 0.25)
            live_badge = Image.new("RGBA", (280, 56), (220, 20, 40, int(230 * lb_op)))
            lb_draw = ImageDraw.Draw(live_badge)
            lb_draw.rounded_rectangle((0, 0, 279, 55), radius=28, outline=(255, 255, 255, int(220 * lb_op)), width=2)
            # Pulse dot
            pulse_rad = int(8 + math.sin(lt * 14.0) * 3)
            lb_draw.ellipse((30 - pulse_rad, 28 - pulse_rad, 30 + pulse_rad, 28 + pulse_rad), fill=(255, 255, 255, 255))
            lb_draw.text((54, 13), "STREAMING LIVE", font=f_segoe_md, fill=(255, 255, 255, 255))
            img.alpha_composite(live_badge, (1340 + shake_x, 330 + shake_y))

        # Live Stream Sessions card
        if lt >= 0.35:
            sc_op = min(1.0, (lt - 0.35) / 0.25)
            if sc_op >= 0.99:
                img.alpha_composite(sched_card, (1210 + shake_x, 420 + shake_y))
            else:
                arr = np.array(sched_card).astype(np.float32)
                arr[:, :, 3] *= sc_op
                img.alpha_composite(Image.fromarray(arr.astype(np.uint8)), (1210 + shake_x, 420 + shake_y))

        # "JOIN THE MADNESS & CHAT!"
        if lt >= 0.5:
            jm_op = min(1.0, (lt - 0.5) / 0.25)
            draw_cached_neon_text(img, "JOIN THE MADNESS & CHAT!", (1480 + shake_x, 640 + shake_y), f_segoe_lg, (255, 255, 255, 255), (0, 229, 255, 200), glow_radius=8, opacity=jm_op)

        # Pre-drop white strobe flashes at 6.35s and 6.45s
        if lt >= 1.25:
            strobe = math.sin((lt - 1.25) * 50.0)
            if strobe > 0.4:
                flash_layer = Image.new("RGBA", (WIDTH, HEIGHT), (255, 255, 255, 180))
                img = Image.alpha_composite(img, flash_layer)

    # =========================================================================
    # SCENE 5: 6.5s - 9.5s (Frames 390 - 569) - THE CLIMAX DROP
    # =========================================================================
    elif t < 9.5:
        lt = t - 6.5 # local time [0.0 to 3.0]

        # Camera Impact Shake (damped oscillation)
        shake_decay = math.exp(-lt * 4.0)
        shake_x = int(math.sin(lt * 45.0) * 18.0 * shake_decay)
        shake_y = int(math.cos(lt * 35.0) * 14.0 * shake_decay)

        # Expanding Shockwave Rings from Drop Impact
        sw_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
        sw_draw = ImageDraw.Draw(sw_layer)
        scx, scy = 960 + shake_x, 440 + shake_y
        for ring_idx in range(3):
            ring_lt = (lt * 1.5 + ring_idx * 0.3)
            if ring_lt < 2.0:
                rad_sw = int(120 + ring_lt * 480)
                alpha_sw = max(0, int(180 * (1.0 - ring_lt / 2.0)))
                sw_color = (0, 229, 255, alpha_sw) if ring_idx % 2 == 0 else (255, 0, 128, alpha_sw)
                sw_draw.ellipse((scx - rad_sw, scy - rad_sw, scx + rad_sw, scy + rad_sw), outline=sw_color, width=6)
        sw_blurred = sw_layer.filter(ImageFilter.GaussianBlur(5))
        img = Image.alpha_composite(img, sw_blurred)

        # Profile Emblem slams down with scale impact (1.35x to 1.0x with elastic bounce)
        slam_scale = 1.0 + 0.35 * math.exp(-lt * 5.0) * math.cos(lt * 16.0)
        cur_p_size = int(p_size * slam_scale)
        p_scaled = profile_circle.resize((cur_p_size, cur_p_size), Image.Resampling.LANCZOS)
        
        # Outer RGB Neon Ring rotating
        ring_img = Image.new("RGBA", (cur_p_size + 80, cur_p_size + 80), (0, 0, 0, 0))
        rdraw = ImageDraw.Draw(ring_img)
        rcx, rcy = (cur_p_size + 80) // 2, (cur_p_size + 80) // 2
        r_rad = cur_p_size // 2 + 10
        rdraw.ellipse((rcx - r_rad, rcy - r_rad, rcx + r_rad, rcy + r_rad), outline=(0, 229, 255, 255), width=7)
        rdraw.ellipse((rcx - r_rad - 8, rcy - r_rad - 8, rcx + r_rad + 8, rcy + r_rad + 8), outline=(255, 0, 128, 220), width=4)
        ring_blurred = ring_img.filter(ImageFilter.GaussianBlur(4))

        px = (WIDTH - cur_p_size) // 2 + shake_x
        py = 80 + shake_y - (cur_p_size - p_size) // 2
        img.alpha_composite(ring_blurred, (px - 40, py - 40))
        img.alpha_composite(p_scaled, (px, py))

        # Specular Light Sweep / Lens Flare across the Gold Crown (0.3s to 1.2s)
        if 0.3 <= lt <= 1.4:
            flare_prog = (lt - 0.3) / 1.1 # 0.0 to 1.0
            flare_x = int(720 + flare_prog * 480)
            flare_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
            fdraw = ImageDraw.Draw(flare_layer)
            fdraw.line([(flare_x - 80, 40), (flare_x + 80, 220)], fill=(255, 255, 255, 240), width=8)
            fdraw.line([(flare_x - 65, 25), (flare_x + 95, 205)], fill=(255, 230, 100, 180), width=22)
            flare_blurred = flare_layer.filter(ImageFilter.GaussianBlur(8))
            img = Image.alpha_composite(img, flare_blurred)

        # Slogans Under Logo
        if lt >= 0.2:
            s_op = min(1.0, (lt - 0.2) / 0.3)
            draw_cached_neon_text(img, "APNA GAME, APNA SCENE!", (960 + shake_x, 870 + shake_y), f_impact_lg, (255, 215, 30, 255), (255, 30, 80, 240), glow_radius=18, opacity=s_op)

        if lt >= 0.45:
            e_op = min(1.0, (lt - 0.45) / 0.3)
            draw_cached_neon_text(img, "GAMING  •  REACTIONS  •  ENTERTAINMENT", (960 + shake_x, 950 + shake_y), f_segoe_lg, (0, 230, 255, 255), (0, 140, 255, 200), glow_radius=10, opacity=e_op)

        # White impact flash right at drop onset (0.0s to 0.3s)
        if lt < 0.3:
            flash_op = int(240 * (1.0 - lt / 0.3))
            flash_layer = Image.new("RGBA", (WIDTH, HEIGHT), (255, 255, 255, flash_op))
            img = Image.alpha_composite(img, flash_layer)

    # =========================================================================
    # SCENE 6: 9.5s - 12.0s (Frames 570 - 719) - OUTRO & SUBSCRIBE CTA
    # =========================================================================
    else:
        lt = t - 9.5 # local time [0.0 to 2.5]

        # Master Watermark Lettering at Top
        wm_op = min(1.0, lt / 0.4)
        if wm_op >= 0.99:
            img.alpha_composite(watermark_s6, ((WIDTH - watermark_s6.width) // 2, 60))
        else:
            arr = np.array(watermark_s6).astype(np.float32)
            arr[:, :, 3] *= wm_op
            img.alpha_composite(Image.fromarray(arr.astype(np.uint8)), ((WIDTH - watermark_s6.width) // 2, 60))

        # Kinetic Golden Motto: "GAME. REACT. REPEAT."
        if lt >= 0.15:
            m_prog = min(1.0, (lt - 0.15) / 0.35)
            m_op = min(1.0, (lt - 0.15) / 0.25)
            draw_cached_neon_text(img, "GAME. REACT. REPEAT.", (960, 540), f_impact_xl, (255, 220, 30, 255), (255, 0, 100, 255), glow_radius=20, opacity=m_op)

        # Subscribe Card bounces up from bottom
        sub_slide = ease_out_back(min(1.0, lt / 0.5))
        sx = (WIDTH - sub_s6.width) // 2
        sy = int(1050 - sub_slide * 390) # settles at 660

        # Subscribe Button Click Reaction at 10.2s (lt = 0.7s)
        btn_scale = 1.0
        if 0.7 <= lt <= 0.85:
            # Button compresses on click
            c_prog = (lt - 0.7) / 0.15
            btn_scale = 0.95 + 0.05 * math.sin(c_prog * math.pi)

        if btn_scale != 1.0:
            cur_sw = int(sub_s6.width * btn_scale)
            cur_sh = int(sub_s6.height * btn_scale)
            cur_sub = sub_s6.resize((cur_sw, cur_sh), Image.Resampling.LANCZOS)
            cur_sx = sx + (sub_s6.width - cur_sw) // 2
            cur_sy = sy + (sub_s6.height - cur_sh) // 2
            img.alpha_composite(sub_box_s6, (sx - 20, sy - 20))
            img.alpha_composite(cur_sub, (cur_sx, cur_sy))
        else:
            img.alpha_composite(sub_box_s6, (sx - 20, sy - 20))
            img.alpha_composite(sub_s6, (sx, sy))

        # Bell Icon position
        bx = sx + int(sub_s6.width * 0.16)
        by = sy + sub_s6.height // 2

        # Animated Cursor moving in and clicking at lt = 0.7s (t = 10.2s)
        if lt < 0.7:
            cur_prog = ease_out_cubic(min(1.0, max(0.0, (lt - 0.25) / 0.45)))
            cur_x = int(1450 - cur_prog * (1450 - (bx + 15)))
            cur_y = int(950 - cur_prog * (950 - (by + 10)))
            cur_op = min(1.0, max(0.0, (lt - 0.25) / 0.2))
            if cur_op >= 0.99:
                img.alpha_composite(cursor_icon, (cur_x, cur_y))
            else:
                arr = np.array(cursor_icon).astype(np.float32)
                arr[:, :, 3] *= cur_op
                img.alpha_composite(Image.fromarray(arr.astype(np.uint8)), (cur_x, cur_y))
        else:
            # Clicked cursor staying at bell
            img.alpha_composite(cursor_icon, (bx + 15, by + 10))

        # Bell Ripple Shockwave Rings emitting upon click at lt = 0.7s (t = 10.2s)
        if lt >= 0.7:
            rip_t = (lt - 0.7)
            r_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
            r_draw = ImageDraw.Draw(r_layer)
            for rad_i in range(3):
                wave_t = rip_t * 2.0 - rad_i * 0.2
                if 0.0 <= wave_t <= 1.0:
                    r_rad = int(25 + wave_t * 90)
                    r_alpha = int(220 * (1.0 - wave_t))
                    r_draw.ellipse((bx - r_rad, by - r_rad, bx + r_rad, by + r_rad), outline=(255, 220, 0, r_alpha), width=3)
            r_blurred = r_layer.filter(ImageFilter.GaussianBlur(3))
            img = Image.alpha_composite(img, r_blurred)

        # Squad Call-to-Action text
        if lt >= 0.4:
            sq_op = min(1.0, (lt - 0.4) / 0.3)
            draw_cached_neon_text(img, "HIT SUBSCRIBE  •  TURN ON NOTIFICATIONS  •  JOIN THE SQUAD!", (960, 920), f_segoe_lg, (0, 240, 255, 255), (0, 140, 255, 200), glow_radius=10, opacity=sq_op)

        # Cinematic Letterbox / Final Fade out to Black (11.4s to 12.0s, lt 1.9s to 2.5s)
        if lt >= 1.9:
            black_op = int(255 * min(1.0, (lt - 1.9) / 0.55))
            black_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, black_op))
            img = Image.alpha_composite(img, black_layer)

    # Render Floating Atmosphere Particles
    render_particles(img, t)

    # Convert to RGB24 bytes for FFmpeg stdin
    return img.convert("RGB").tobytes()

# Main Execution Routine
def main():
    start_time = time.time()
    print("Launching FFmpeg sub-process...")
    
    cmd = [
        ffmpeg_exe,
        "-y",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-s", f"{WIDTH}x{HEIGHT}",
        "-pix_fmt", "rgb24",
        "-r", str(FPS),
        "-i", "-", # Stdin pipe
        "-i", audio_path, # Synchronized Master Audio
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "18", # Pristine broadcast quality
        "-pix_fmt", "yuv420p", # Standard player compatibility
        "-c:a", "aac",
        "-b:a", "320k", # High-fidelity 320 kbps AAC audio
        "-shortest",
        output_mp4
    ]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)

    print(f"Streaming {TOTAL_FRAMES} frames into FFmpeg pipeline...")
    last_print = time.time()
    
    for f in range(TOTAL_FRAMES):
        raw_bytes = render_frame(f)
        proc.stdin.write(raw_bytes)

        if f % 60 == 0 or f == TOTAL_FRAMES - 1:
            elapsed = time.time() - start_time
            fps_render = (f + 1) / max(0.001, elapsed)
            rem_sec = (TOTAL_FRAMES - (f + 1)) / max(0.001, fps_render)
            print(f"Rendered frame {f+1}/{TOTAL_FRAMES} ({((f+1)/TOTAL_FRAMES)*100:.1f}%) | Speed: {fps_render:.1f} fps | ETA: {rem_sec:.1f}s")

    print("Closing stdin pipe and finalizing FFmpeg encoding...")
    proc.stdin.close()
    stdout_data, stderr_data = proc.communicate()

    if proc.returncode != 0:
        print("FFmpeg Error:")
        print(stderr_data.decode("utf-8", errors="ignore"))
        sys.exit(proc.returncode)

    total_time = time.time() - start_time
    file_size_mb = os.path.getsize(output_mp4) / (1024 * 1024)
    print("=" * 60)
    print(f"SUCCESS! Render completed in {total_time:.1f} seconds!")
    print(f"Output Video: {output_mp4}")
    print(f"File Size: {file_size_mb:.2f} MB")
    print("=" * 60)

if __name__ == "__main__":
    main()
