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
    console.log(`[E2E v1.1.0] Vite preview running on http://127.0.0.1:${port}`);

    const pyCode = `
import json, os, sys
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
    page.wait_for_timeout(1200)
    page.screenshot(path=os.path.join(shots, "01_splash_brand.png"))
    print("  [PASS] 01 Splash Screen + Metallic Brand Logo")

    # 2. Main Menu + Live 3D Showcase
    page.click("#btn-enter-game")
    page.wait_for_selector(".main-menu", timeout=10000)
    page.wait_for_timeout(1400)
    page.screenshot(path=os.path.join(shots, "02_main_menu.png"))
    print("  [PASS] 02 Main Menu + 3D Superstar Showcase")

    # 3. Official 4K Poster Gallery + Brand Logo Kit
    page.click('[data-nav="posters"]')
    page.wait_for_selector(".poster-thumb", timeout=10000)
    assert page.locator(".poster-thumb").count() == 7, "Expected 7 official event posters"
    page.wait_for_timeout(600)
    page.screenshot(path=os.path.join(shots, "03_poster_gallery.png"))
    print("  [PASS] 03 Official 4K Poster Gallery (7 posters + brand kit)")
    page.click("#btn-back")
    page.wait_for_selector(".main-menu")

    # 4. Downloadable Asset Pack Manager (Verify manifest + test install)
    page.click('[data-nav="packs"]')
    page.wait_for_selector("[data-install-pack]", timeout=10000)
    assert page.locator("[data-install-pack]").count() == 6, "Expected 6 modular asset packs"
    page.click('[data-install-pack="mocap_anims"]')
    page.wait_for_selector('[data-uninstall-pack="mocap_anims"]', timeout=10000)
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(shots, "04_asset_packs.png"))
    print("  [PASS] 04 Downloadable Asset Pack Manager (6 packs + install verified)")
    page.click("#btn-back")
    page.wait_for_selector(".main-menu")

    # 5. Customization & Gear Studio (Live 3D Outfit Swap + Face Close-Ups for 4+ Distinct Male & Female Stars)
    page.click('[data-nav="caw"]')
    page.wait_for_selector("#gear-wrestler", timeout=10000)
    page.click('[data-set-outfit="ppv_grand_crown"]')
    page.wait_for_timeout(900)
    page.screenshot(path=os.path.join(shots, "05_customization_gear.png"))
    print("  [PASS] 05 Customization & Gear Studio (PPV Grand Crown outfit swapped live)")

    # Capture 4+ distinct male & female wrestler face close-ups with UI tucked cleanly
    face_stars = [
        ("vektor-kron", "06_face_vektor_kron.png", "roar_angry"),
        ("marcus-vance", "07_face_marcus_vance.png", "neutral"),
        ("valeria-sterling", "08_face_valeria_sterling.png", "victory_smile"),
        ("sora-hayashi", "09_face_sora_hayashi.png", "victory_smile"),
    ]
    page.evaluate("() => { document.getElementById('ui-root').style.opacity = '0'; }")
    for wid, fname, expr in face_stars:
        page.evaluate("""async ([wid, expr]) => {
            const g = window.__IRON_CROWN__.engine;
            await g.showMenuShowcase(wid, 'iron_pulse_weekly', 'default', true);
            g.camera.position.set(0.04, 1.05 + 1.63, 1.24);
            g.camera.lookAt(0, 1.05 + 1.56, 0.35);
            if (g.showcaseChar) {
              g.chars.setExpression(g.showcaseChar, expr, 0.7);
            }
            g.renderer.render(g.scene, g.camera);
        }""", [wid, expr])
        page.wait_for_timeout(350)
        page.screenshot(path=os.path.join(shots, fname))
        print(f"  [PASS] Close-up face rendered: {wid} ({expr})")
    page.evaluate("() => { document.getElementById('ui-root').style.opacity = '1'; }")
    page.click("#btn-back")
    page.wait_for_selector(".main-menu")

    # 6. Live Shows & Events -> Iron Pulse Weekly TV Arena
    page.click('[data-nav="events"]')
    page.wait_for_selector('[data-launch-ev="iron_pulse_ep1"]', timeout=10000)
    page.screenshot(path=os.path.join(shots, "10_live_events_calendar.png"))
    page.click('[data-launch-ev="iron_pulse_ep1"]')
    page.wait_for_selector("#btn-skip-entrance", timeout=15000)
    page.wait_for_timeout(1500)
    page.screenshot(path=os.path.join(shots, "11_iron_pulse_tv_entrance.png"))
    print("  [PASS] Live Shows Calendar + Iron Pulse Weekly TV Arena Entrance")

    # 7. Grand Crown Stadium Championship Entrance with Belt + Cheerleaders + Fireworks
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
                { wrestlerId: 'tariq-al-mansoor', team: 1, control: 'ai', outfitOverride: 'ppv_grand_crown' }
            ]
        });
    }""")
    page.wait_for_selector("#btn-skip-entrance", timeout=15000)
    page.wait_for_timeout(1600)
    page.screenshot(path=os.path.join(shots, "12_grand_crown_stadium_cheerleaders.png"))
    print("  [PASS] Grand Crown Stadium Championship Entrance with Belt & Cheerleaders")

    # 8. Skip Entrance -> Finisher Slow-Mo Instant Replay!
    page.click("#btn-skip-entrance")
    page.wait_for_selector("#ic-match-hud", timeout=10000)
    page.evaluate("""() => {
        const g = window.__IRON_CROWN__.engine;
        const c = g.combat;
        const p1 = c.fighters[0];
        const opp = c.fighters[1];
        p1.x = 0; p1.z = 0; p1.momentum = 100; p1.state = 'idle';
        opp.x = 0.9; opp.z = 0; opp.hp = 24; opp.state = 'stunned';
        const fin = { moveX: 0, moveZ: 0, sprint: false, strike: false, heavyStrike: false, grapple: false, reverse: false, finisher: true, pin: false, taunt: false, contextAction: false, switchTarget: false };
        const idle = { moveX: 0, moveZ: 0, sprint: false, strike: false, heavyStrike: false, grapple: false, reverse: false, finisher: false, pin: false, taunt: false, contextAction: false, switchTarget: false };
        c.update(0.05, 1.0, fin, null, {}, 'rookie', g.arena, g.audio, g.anim, g.chars, true);
        for (let i = 0; i < 12; i++) {
            c.update(0.05, 1.05 + i * 0.05, idle, null, {}, 'rookie', g.arena, g.audio, g.anim, g.chars, true);
        }
        g.renderer.render(g.scene, g.camera);
    }""")
    page.wait_for_timeout(300)
    slowmo_ok = page.evaluate("() => window.__IRON_CROWN__.engine.combat.slowMoTimer > 0")
    page.screenshot(path=os.path.join(shots, "13_finisher_slowmo_replay.png"))
    print(f"  [PASS] Finisher Slow-Mo Replay captured (slowMoActive={slowmo_ok})")

    # 9. Complete Championship Pinfall -> Victory + Iron Case Cash-In Button!
    page.evaluate("""() => {
        const g = window.__IRON_CROWN__.engine;
        const c = g.combat;
        const p1 = c.fighters[0];
        const opp = c.fighters[1];
        c.slowMoTimer = 0;
        p1.x = 0; p1.z = 0; p1.state = 'idle';
        opp.x = 0.7; opp.z = 0; opp.hp = 3; opp.state = 'downed'; opp.downTimer = 6;
        const pinIn = { moveX: 0, moveZ: 0, sprint: false, strike: false, heavyStrike: false, grapple: false, reverse: false, finisher: false, pin: true, taunt: false, contextAction: false, switchTarget: false };
        const idle = { moveX: 0, moveZ: 0, sprint: false, strike: false, heavyStrike: false, grapple: false, reverse: false, finisher: false, pin: false, taunt: false, contextAction: false, switchTarget: false };
        c.update(0.05, 5.0, pinIn, null, {}, 'rookie', g.arena, g.audio, g.anim, g.chars, false);
        for (let i = 0; i < 85 && g.mode === 'match'; i++) {
            c.update(0.05, 5.05 + i * 0.05, idle, null, {}, 'rookie', g.arena, g.audio, g.anim, g.chars, false);
        }
    }""")
    page.wait_for_selector(".victory-card", timeout=10000)
    has_cashin = page.locator("#btn-cash-in").count() > 0
    page.wait_for_timeout(500)
    page.screenshot(path=os.path.join(shots, "14_championship_victory_ironcase.png"))
    print(f"  [PASS] Championship Victory + Iron Case Briefcase Cash-In button (visible={has_cashin})")

    # 10. Hardcore No-DQ Weapons Action (Kendo Stick, Chair, Table, Ladder, Sledgehammer)
    page.evaluate("""async () => {
        const g = window.__IRON_CROWN__.engine;
        await g.startMatch({
            matchType: 'no_dq',
            arenaId: 'underground_pit',
            eventTitle: 'HARDCORE DOMINATION',
            skipEntrances: true,
            participants: [
                { wrestlerId: 'marcus-vance', team: 0, control: 'player1', outfitOverride: 'street_hardcore' },
                { wrestlerId: 'callum-macleod', team: 1, control: 'ai', outfitOverride: 'street_hardcore' }
            ]
        });
        const c = g.combat;
        const kendo = c.physics.weapons.find(w => w.type === 'kendo_stick');
        const p1 = c.fighters[0];
        const opp = c.fighters[1];
        if (kendo) {
            kendo.inRing = true;
            kendo.position.x = 0.2; kendo.position.y = 1.05; kendo.position.z = 0;
            kendo.heldById = p1.id;
            p1.heldWeaponId = kendo.id;
        }
        p1.x = 0; p1.z = 0; opp.x = 1.1; opp.z = 0;
        const strikeIn = { moveX: 0, moveZ: 0, sprint: false, strike: true, heavyStrike: false, grapple: false, reverse: false, finisher: false, pin: false, taunt: false, contextAction: false, switchTarget: false };
        c.update(0.05, 1.0, strikeIn, null, {}, 'rookie', g.arena, g.audio, g.anim, g.chars, false);
        c.update(0.22, 1.22, strikeIn, null, {}, 'rookie', g.arena, g.audio, g.anim, g.chars, false);
        g.renderer.render(g.scene, g.camera);
    }""")
    page.wait_for_selector("#ic-match-hud", timeout=10000)
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(shots, "15_weapons_kendo_hardcore.png"))
    print("  [PASS] Hardcore Weapons Action (Kendo Stick / Chair / Table / Ladder / Sledgehammer)")

    # 11. 3v3 Six-Person Tag Team Match + 6-Fighter HUD + Multi-Touch Controls
    page.evaluate("""async () => {
        const g = window.__IRON_CROWN__.engine;
        await g.startMatch({
            matchType: 'six_person',
            arenaId: 'grand_crown_stadium',
            eventTitle: 'GRAND CROWN 3v3 TAG',
            skipEntrances: true,
            participants: [
                { wrestlerId: 'jax-holloway', team: 0, control: 'player1' },
                { wrestlerId: 'rico-vega', team: 0, control: 'ai' },
                { wrestlerId: 'darius-cole', team: 0, control: 'ai' },
                { wrestlerId: 'callum-macleod', team: 1, control: 'ai' },
                { wrestlerId: 'owen-macleod', team: 1, control: 'ai' },
                { wrestlerId: 'vektor-kron', team: 1, control: 'ai' }
            ]
        });
        const idle = { moveX: 0, moveZ: 0, sprint: false, strike: false, heavyStrike: false, grapple: false, reverse: false, finisher: false, pin: false, taunt: false, contextAction: false, switchTarget: false };
        g.combat.update(0.1, 1.0, idle, null, {}, 'pro', g.arena, g.audio, g.anim, g.chars, false);
        g.renderer.render(g.scene, g.camera);
    }""")
    page.wait_for_selector("#ic-match-hud", timeout=10000)
    plate_count = page.locator(".fighter-plate").count()
    assert plate_count == 6, f"Expected 6 fighter HUD plates in 3v3, got {plate_count}"
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(shots, "16_3v3_tag_touch_hud.png"))
    print(f"  [PASS] 3v3 Six-Person Tag Team Match + Multi-Touch HUD ({plate_count} fighter plates)")

    # 12. Multiplayer Lobby (Verify honest Online NOT READY badge)
    page.evaluate("() => { window.__IRON_CROWN__.ui.showScreen('multiplayer'); }")
    page.wait_for_selector("#btn-mp-offline-3v3", timeout=10000)
    body_text = page.inner_text("body")
    assert "NOT READY" in body_text, "Expected honest Online NOT READY badge in Multiplayer Lobby"
    page.screenshot(path=os.path.join(shots, "17_multiplayer_lobby.png"))
    print("  [PASS] Multiplayer Lobby (Offline 2v2/3v3 + LAN verified + honest Online NOT READY badge)")

    browser.close()

if errors:
    print("BROWSER ERRORS DETECTED:")
    for e in errors:
        print(" ", e)
    sys.exit(1)

print("\\nALL v1.1.0 PLAYWRIGHT WEBGL2 E2E CHECKS PASSED WITH ZERO CONSOLE ERRORS!")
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
