#!/usr/bin/env python3
# Builds index.html for the Manjha Mafia mission reel (1080x1920, 30 fps, VO-timed cuts).
D = 88.6
SHOTS = [  # name, start, end
    ("hookA", 0.00, 4.10), ("stall", 4.10, 9.65), ("brief", 9.65, 15.95), ("rasik", 15.95, 24.95),
    ("spool", 24.95, 27.20), ("popat", 27.20, 35.20), ("tail", 35.20, 48.85), ("godown", 48.85, 51.75),
    ("crates", 51.75, 54.45), ("firki", 54.45, 60.35), ("chase", 60.35, 63.75), ("caught", 63.75, 69.85),
    ("thana", 69.85, 73.90), ("popat2", 73.90, 81.20), ("finale", 81.20, D),
]
FLASH = [(52.55, .7), (53.25, .7), (53.95, .7)]
vids = []
for i, (n, a, b) in enumerate(SHOTS):
    vids.append(f'      <video id="s-{n}" class="clip shot" src="assets/footage/{n}.mp4" muted playsinline '
                f'data-start="{a:.2f}" data-duration="{b-a:.2f}" data-track-index="0" style="z-index:{i+1}"></video>')
fl = "\n".join(f'      tl.set("#flash", {{ opacity: {g} }}, {t}); tl.to("#flash", {{ opacity: 0, duration: 0.22, ease: "power2.out" }}, {t+0.02});' for t, g in FLASH)
html = f'''<!doctype html>
<html lang="en" data-resolution="portrait">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1080, height=1920" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      @font-face {{ font-family: "Bricolage Grotesque"; src: url("assets/fonts/BricolageGrotesque.ttf"); font-weight: 200 800; }}
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ margin: 0; width: 1080px; height: 1920px; overflow: hidden; background: #050608; }}
      #root {{ position: relative; width: 100%; height: 100%; overflow: hidden; font-family: "Bricolage Grotesque", sans-serif; color: #fbf6ee; }}
      .shot {{ position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; object-fit: cover; }}
      #flash {{ position: absolute; inset: 0; z-index: 45; background: #ffffff; opacity: 0; }}
      #fade {{ position: absolute; inset: 0; z-index: 60; background: #000; opacity: 0; }}
      #case {{ position: absolute; left: 60px; top: 520px; width: 960px; z-index: 50; opacity: 0; transform-origin: 50% 50%; }}
      #case img {{ display: block; width: 960px; border-radius: 26px; box-shadow: 0 30px 80px rgba(0,0,0,.55), 0 0 0 2px rgba(255,159,28,.45); }}
      #end {{ position: absolute; left: 0; width: 1080px; top: 520px; z-index: 50; text-align: center; opacity: 0;
              font-size: 128px; font-weight: 800; letter-spacing: -0.035em; line-height: 1;
              text-shadow: 0 6px 40px rgba(0,0,0,.45), 0 2px 6px rgba(0,0,0,.5); }}
      #end span {{ color: #ffb754; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{D}" data-width="1080" data-height="1920">
{chr(10).join(vids)}
      <div id="flash"></div>
      <div id="case"><img src="assets/img/casecard.png" alt="" /></div>
      <div id="end">amdavad<span>.life</span></div>
      <div id="fade"></div>
      <audio id="mix" src="assets/audio/mix.m4a" data-start="0" data-duration="{D}" data-track-index="1" data-volume="1"></audio>
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      const tl = gsap.timeline({{ paused: true }});
      tl.set("#flash", {{ opacity: 0 }}, 0);
{fl}
      tl.set("#flash", {{ opacity: 0.85 }}, 60.33); tl.to("#flash", {{ opacity: 0, duration: 0.3, ease: "power2.out" }}, 60.36);
      tl.set("#flash", {{ opacity: 0.9 }}, 69.85); tl.to("#flash", {{ opacity: 0, duration: 0.35, ease: "power2.out" }}, 69.88);
      tl.fromTo("#case", {{ opacity: 0, scale: 0.86, y: 40 }}, {{ opacity: 1, scale: 1, y: 0, duration: 0.45, ease: "back.out(1.6)" }}, 70.0);
      tl.to("#case", {{ opacity: 0, duration: 0.2 }}, 73.70);
      tl.fromTo("#end", {{ opacity: 0, y: 30 }}, {{ opacity: 1, y: 0, duration: 0.6, ease: "power3.out" }}, 83.40);
      tl.fromTo("#fade", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.5, ease: "none" }}, {D-0.5:.2f});
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
'''
open('/tmp/claude-0/s/281097845495/scratchpad/manjha-reel/index.html', 'w').write(html)
print('ok', sum(round((b-a)*30) for _, a, b in SHOTS), 'frames')
