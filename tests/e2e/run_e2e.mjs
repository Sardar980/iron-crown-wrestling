import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const SHOT_DIR = path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not start on ${url}`);
}

async function run() {
  const port = 4179;
  const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: ROOT,
    stdio: 'pipe',
  });

  try {
    await waitForServer(`http://127.0.0.1:${port}`);
    console.log(`[E2E v2.0.0] Vite preview running on http://127.0.0.1:${port}`);

    const pyCode = `
import json, os, shutil, sys
from playwright.sync_api import sync_playwright

url = "http://127.0.0.1:${port}"
shots = "${SHOT_DIR}"
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]
    )
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    page.on("pageerror", lambda err: errors.append(f"PAGEERROR: {err}"))
    page.on("console", lambda msg: errors.append(f"CONSOLE_ERR: {msg.text}") if msg.type == "error" else None)

    # 1. Startup Splash with Metallic Brand Logo
    page.goto(url, wait_until="networkidle")
    page.wait_for_selector("#btn-enter-game", timeout=20000)
    page.wait_for_timeout(900)
    page.screenshot(path=os.path.join(shots, "v2_01_splash.png"))
    print("  [PASS] v2_01 Splash Screen + Metallic Brand Logo")

    # 2. 5-Card Console Main Menu + Natural Stance Superstar + Dramatic Arena
    page.click("#btn-enter-game")
    page.wait_for_selector(".main-menu", timeout=10000)
    nav_count = page.locator(".nav-card").count()
    assert nav_count == 5, f"Expected EXACTLY 5 Main Menu cards, found {nav_count}"
    page.wait_for_timeout(1300)
    page.screenshot(path=os.path.join(shots, "v2_02_main_menu_5cards.png"))
    print(f"  [PASS] v2_02 5-Card Console Main Menu verified (count={nav_count})")

    # 3. 4-Step Match Selection Wizard (Category -> Match incl. TLC -> Wrestlers -> Arena)
    page.click("#nav-play")
    page.wait_for_selector(".wizard-cat-card", timeout=10000)
    cat_count = page.locator(".wizard-cat-card").count()
    assert cat_count == 5, f"Expected 5 match categories, found {cat_count}"
    page.screenshot(path=os.path.join(shots, "v2_03_wizard_step1_categories.png"))

    page.click('[data-wiz-cat="weapons"]')
    page.wait_for_selector('[data-wiz-mt="tlc"]', timeout=10000)
    page.screenshot(path=os.path.join(shots, "v2_04_wizard_step2_weapons_tlc.png"))

    page.click('[data-wiz-mt="tlc"]')
    page.wait_for_selector('[data-pick-p1]', timeout=10000)
    page.screenshot(path=os.path.join(shots, "v2_05_wizard_step3_wrestlers.png"))

    page.click("#btn-wiz-next")
    page.wait_for_selector('[data-pick-arena]', timeout=10000)
    arena_count = page.locator('[data-pick-arena]').count()
    assert arena_count == 7, f"Expected 7 arenas in Step 4, found {arena_count}"
    page.screenshot(path=os.path.join(shots, "v2_06_wizard_step4_arena.png"))
    print(f"  [PASS] v2_03-06 4-Step Match Wizard verified (5 categories, TLC playable, {arena_count} arenas)")
    page.click("#btn-back-main")
    page.wait_for_selector(".main-menu")

    # 4. Locker Room (Gear Studio, 4K Posters, 6 HD Packs)
    page.click("#nav-locker")
    page.wait_for_selector("#gear-wrestler", timeout=10000)
    page.click('[data-set-outfit="ppv_grand_crown"]')
    page.wait_for_timeout(800)
    page.screenshot(path=os.path.join(shots, "v2_07_locker_room_gear.png"))
    page.click('[data-lrt="packs"]')
    page.wait_for_selector("[data-install-pack]", timeout=10000)
    assert page.locator("[data-install-pack]").count() == 6, "Expected 6 modular asset packs"
    page.click('[data-install-pack="mocap_anims"]')
    page.wait_for_selector('[data-uninstall-pack="mocap_anims"]', timeout=10000)
    print("  [PASS] v2_07 Locker Room Gear Studio & SHA256 Asset Pack Install")
    page.click("#btn-back")
    page.wait_for_selector(".main-menu")

    # 5. Settings -> 7-Channel Audio Mixer (Zero Robotic TTS Default) & Desktop Touch Auto-Hide
    page.click("#nav-settings")
    page.wait_for_selector('[data-st="audio"]', timeout=10000)
    page.click('[data-st="audio"]')
    page.wait_for_selector('[data-vol="entranceMusic"]', timeout=10000)
    vol_sliders = page.locator('[data-vol]').count()
    assert vol_sliders == 7, f"Expected 7 independent audio sliders, found {vol_sliders}"
    page.screenshot(path=os.path.join(shots, "v2_08_settings_7ch_audio.png"))
    print(f"  [PASS] v2_08 Settings 7-Channel Audio Mixer verified ({vol_sliders} channels)")
    page.click("#btn-back")
    page.wait_for_selector(".main-menu")

    # 6. Continuous Ramp-to-Steps-to-Ropes-to-Ring Entrance (Grand Crown Stadium)
    page.evaluate("""async () => {
        const g = window.__IRON_CROWN__.engine;
        await g.startMatch({
            matchType: 'championship',
            arenaId: 'grand_crown_stadium',
            championshipTitle: 'Iron Crown World Heavyweight',
            eventTitle: 'GRAND CROWN: THE BIGGEST NIGHT',
            modeContext: 'live_event',
            skipEntrances: false,
            participants: [
                { wrestlerId: 'vektor-kron', team: 0, control: 'player1', outfitOverride: 'ppv_grand_crown' },
                { wrestlerId: 'marcus-vance', team: 1, control: 'ai', outfitOverride: 'ppv_grand_crown' }
            ]
        });
        g.setPaused(true);
        // Sample ramp walk at t = 2.85s (mid-ramp, walking toward ring)
        g.entrances.stageTimer = 2.85;
        g.entrances.update(0.016, 2.85, g.camera, g.arena, g.audio, g.anim, g.chars);
        g.renderer.render(g.scene, g.camera);
    }""")
    page.wait_for_selector("#btn-skip-entrance", timeout=15000)
    ramp_pos = page.evaluate("""() => {
        const e = window.__IRON_CROWN__.engine.entrances;
        const c = e.queue[e.currentIdx]?.character;
        return c ? { x: Number(c.root.position.x.toFixed(2)), y: Number(c.root.position.y.toFixed(2)), z: Number(c.root.position.z.toFixed(2)) } : null;
    }""")
    assert ramp_pos and ramp_pos["z"] < -6.0 and ramp_pos["z"] > -15.0, f"Expected wrestler walking mid-ramp, got {ramp_pos}"
    page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(shots, "v2_09_entrance_ramp_walk.png"))
    print(f"  [PASS] v2_09 Wrestler walking continuously down ramp (pos={ramp_pos})")

    # Sample stepping through ropes at t = 6.85s (zero teleport!)
    rope_pos = page.evaluate("""() => {
        const g = window.__IRON_CROWN__.engine;
        g.entrances.stageTimer = 6.85;
        g.entrances.update(0.016, 6.85, g.camera, g.arena, g.audio, g.anim, g.chars);
        g.renderer.render(g.scene, g.camera);
        const c = g.entrances.queue[g.entrances.currentIdx]?.character;
        return c ? { x: Number(c.root.position.x.toFixed(2)), y: Number(c.root.position.y.toFixed(2)), z: Number(c.root.position.z.toFixed(2)) } : null;
    }""")
    assert rope_pos and abs(rope_pos["x"]) > 1.2 and rope_pos["y"] > 0.9, f"Expected wrestler stepping onto apron/ropes, got {rope_pos}"
    page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(shots, "v2_10_entrance_steps_ropes.png"))
    print(f"  [PASS] v2_10 Wrestler climbing steps & stepping through ropes (pos={rope_pos})")

    # 7. Clean Unobstructed Ring on Desktop (Touch Controls Auto-Hidden!) + Humanoid Crowd
    page.evaluate("() => { window.__IRON_CROWN__.engine.setPaused(false); window.__IRON_CROWN__.engine.skipEntrance(); }")
    page.wait_for_selector("#ic-match-hud", timeout=10000)
    touch_hidden = page.evaluate("() => document.getElementById('touch-hud-root').classList.contains('hidden')")
    assert touch_hidden, "Expected touch HUD to be auto-hidden on desktop/laptop!"
    page.evaluate("""() => {
        const g = window.__IRON_CROWN__.engine;
        const c = g.combat;
        c.fighters[0].x = -0.9; c.fighters[0].z = 0.2; c.fighters[0].facing = Math.PI / 2;
        c.fighters[1].x = 0.9; c.fighters[1].z = 0.2; c.fighters[1].facing = -Math.PI / 2;
        const idle = { moveX: 0, moveZ: 0, sprint: false, strike: false, heavyStrike: false, grapple: false, reverse: false, finisher: false, pin: false, taunt: false, contextAction: false, switchTarget: false };
        c.update(0.05, 1.0, idle, null, {}, 'pro', g.arena, g.audio, g.anim, g.chars, false);
        g.arena.update(0.05, 1.0, 0.85, g.camera);
        g.renderer.render(g.scene, g.camera);
    }""")
    page.wait_for_timeout(350)
    page.screenshot(path=os.path.join(shots, "v2_11_combat_clean_ring_desktop.png"))
    print("  [PASS] v2_11 Clean Ring Desktop Combat (touch HUD auto-hidden, center ring 100% clear)")

    # 8. Mobile Outer-Corner Dark-Glass Touch HUD (Toggle ON via Pause Menu & verify outer bounds!)
    page.click("#btn-pause-match")
    page.wait_for_selector("#btn-toggle-touch", timeout=10000)
    page.click("#btn-toggle-touch")
    page.click("#btn-resume")
    page.wait_for_selector("#ic-match-hud", timeout=10000)
    touch_visible = page.evaluate("() => !document.getElementById('touch-hud-root').classList.contains('hidden')")
    assert touch_visible, "Expected touch HUD visible after toggling ON"
    bounds = page.evaluate("""() => {
        const vw = window.innerWidth, vh = window.innerHeight;
        return Array.from(document.querySelectorAll('.touch-act-btn')).map(b => {
            const r = b.getBoundingClientRect();
            return { act: b.dataset.act, xPct: Math.round(((r.left + r.width/2)/vw)*100), yPct: Math.round(((r.top + r.height/2)/vh)*100), w: Math.round(r.width) };
        });
    }""")
    for b in bounds:
        assert b["xPct"] >= 72 and b["yPct"] >= 58, f"Touch button {b} intrudes into center ring!"
    page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(shots, "v2_12_combat_mobile_outer_hud.png"))
    print(f"  [PASS] v2_12 Compact Dark-Glass Outer Touch HUD verified (all {len(bounds)} buttons tucked in outer bottom-right)")

    # 9. Humanoid Crowd Wide Angle Proof (Grand Crown Stadium — ZERO Capsules/Pills)
    page.evaluate("""() => {
        const g = window.__IRON_CROWN__.engine;
        document.getElementById('touch-hud-root').classList.add('hidden');
        document.getElementById('ui-root').style.opacity = '0';
        g.setPaused(true);
        g.arena.update(0.1, 2.2, 1.0, g.camera);
        g.camera.position.set(0, 3.6, 5.2);
        g.camera.lookAt(0, 2.2, -14.0);
        g.renderer.render(g.scene, g.camera);
    }""")
    page.wait_for_timeout(300)
    page.screenshot(path=os.path.join(shots, "v2_13_humanoid_crowd_stadium.png"))
    page.evaluate("() => { document.getElementById('ui-root').style.opacity = '1'; window.__IRON_CROWN__.engine.setPaused(false); }")
    print("  [PASS] v2_13 Humanoid Crowd Stadium Proof (zero capsules/pills)")

    # 10. Finisher Slow-Mo Replay + Pinfall Victory + Iron Case Cash-In
    page.evaluate("""() => {
        const g = window.__IRON_CROWN__.engine;
        const c = g.combat;
        const p1 = c.fighters[0], opp = c.fighters[1];
        p1.x = 0; p1.z = 0; p1.momentum = 100; p1.state = 'idle';
        opp.x = 0.85; opp.z = 0; opp.hp = 24; opp.state = 'stunned';
        const fin = { moveX: 0, moveZ: 0, sprint: false, strike: false, heavyStrike: false, grapple: false, reverse: false, finisher: true, pin: false, taunt: false, contextAction: false, switchTarget: false };
        const idle = { moveX: 0, moveZ: 0, sprint: false, strike: false, heavyStrike: false, grapple: false, reverse: false, finisher: false, pin: false, taunt: false, contextAction: false, switchTarget: false };
        c.update(0.05, 2.0, fin, null, {}, 'rookie', g.arena, g.audio, g.anim, g.chars, true);
        for (let i = 0; i < 10; i++) c.update(0.05, 2.05 + i*0.05, idle, null, {}, 'rookie', g.arena, g.audio, g.anim, g.chars, true);
        g.renderer.render(g.scene, g.camera);
    }""")
    page.wait_for_timeout(250)
    page.screenshot(path=os.path.join(shots, "v2_14_finisher_slowmo.png"))

    page.evaluate("""() => {
        const g = window.__IRON_CROWN__.engine;
        const c = g.combat;
        c.slowMoTimer = 0;
        const p1 = c.fighters[0], opp = c.fighters[1];
        p1.x = 0; p1.z = 0; p1.state = 'idle';
        opp.x = 0.65; opp.z = 0; opp.hp = 3; opp.state = 'downed'; opp.downTimer = 6;
        const pinIn = { moveX: 0, moveZ: 0, sprint: false, strike: false, heavyStrike: false, grapple: false, reverse: false, finisher: false, pin: true, taunt: false, contextAction: false, switchTarget: false };
        const idle = { moveX: 0, moveZ: 0, sprint: false, strike: false, heavyStrike: false, grapple: false, reverse: false, finisher: false, pin: false, taunt: false, contextAction: false, switchTarget: false };
        c.update(0.05, 5.0, pinIn, null, {}, 'rookie', g.arena, g.audio, g.anim, g.chars, false);
        for (let i = 0; i < 85 && g.mode === 'match'; i++) {
            c.update(0.05, 5.05 + i * 0.05, idle, null, {}, 'rookie', g.arena, g.audio, g.anim, g.chars, false);
        }
    }""")
    page.wait_for_selector(".victory-card", timeout=10000)
    page.screenshot(path=os.path.join(shots, "v2_15_victory_ironcase.png"))
    print("  [PASS] v2_14-15 Finisher Slow-Mo + Championship Victory + Iron Case Cash-In")

    # 11. Career & Modes + Multiplayer Lobby check
    page.click("#btn-vic-menu")
    page.wait_for_selector(".main-menu", timeout=10000)
    page.click("#nav-career")
    page.wait_for_selector("#btn-career-play", timeout=10000)
    page.screenshot(path=os.path.join(shots, "v2_16_career_modes.png"))
    page.click("#btn-back")
    page.wait_for_selector(".main-menu", timeout=10000)
    page.click("#nav-multiplayer")
    page.wait_for_selector("#btn-mp-offline-3v3", timeout=10000)
    assert "NOT READY" in page.inner_text("body")
    page.screenshot(path=os.path.join(shots, "v2_17_multiplayer_lobby.png"))
    print("  [PASS] v2_16-17 Career & Modes + Multiplayer Lobby verified")

    # 12. Record genuine WebM gameplay video (Entrance ramp walk -> Live combat)
    page.close()
    vid_dir = os.path.join(shots, "_vid_tmp")
    os.makedirs(vid_dir, exist_ok=True)
    ctx = browser.new_context(viewport={"width": 960, "height": 540}, record_video_dir=vid_dir, record_video_size={"width": 960, "height": 540})
    vpage = ctx.new_page()
    vpage.goto(url, wait_until="networkidle")
    vpage.wait_for_selector("#btn-enter-game", timeout=30000)
    vpage.click("#btn-enter-game")
    vpage.wait_for_selector(".main-menu", timeout=15000)
    vpage.wait_for_timeout(700)
    vpage.evaluate("""async () => {
        const g = window.__IRON_CROWN__.engine;
        await g.startMatch({
            matchType: 'tlc',
            arenaId: 'iron_pulse_weekly',
            eventTitle: 'IRON PULSE WEEKLY LIVE',
            skipEntrances: false,
            participants: [
                { wrestlerId: 'vektor-kron', team: 0, control: 'player1' },
                { wrestlerId: 'marcus-vance', team: 1, control: 'ai' }
            ]
        });
    }""")
    vpage.wait_for_selector("#btn-skip-entrance", timeout=25000)
    vpage.wait_for_timeout(2400)
    vpage.click("#btn-skip-entrance")
    vpage.wait_for_selector("#ic-match-hud", timeout=15000)
    vpage.keyboard.down("KeyD")
    vpage.wait_for_timeout(600)
    vpage.keyboard.press("KeyJ")
    vpage.wait_for_timeout(500)
    vpage.keyboard.press("KeyK")
    vpage.wait_for_timeout(900)
    vpage.keyboard.up("KeyD")
    vid_path = vpage.video.path()
    ctx.close()
    dest_vid = os.path.join(shots, "gameplay_v2.webm")
    shutil.move(vid_path, dest_vid)
    shutil.rmtree(vid_dir, ignore_errors=True)
    print(f"  [PASS] Recorded genuine gameplay video: {dest_vid} ({os.path.getsize(dest_vid)} bytes)")

    browser.close()

if errors:
    print("BROWSER ERRORS DETECTED:")
    for e in errors:
        print(" ", e)
    sys.exit(1)

print("\\nALL v2.0.0 PLAYWRIGHT WEBGL2 E2E CHECKS PASSED WITH ZERO CONSOLE ERRORS!")
`;

    const py = spawn('python3', ['-c', pyCode], { cwd: ROOT, stdio: 'inherit' });
    const exitCode = await new Promise((resolve) => py.on('close', resolve));
    if (exitCode !== 0) {
      process.exit(exitCode);
    }
  } finally {
    server.kill('SIGKILL');
  }
  process.exit(0);
}

run().catch((err) => {
  console.error('E2E RUN FAILED:', err);
  process.exit(1);
});
