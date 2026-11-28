"""Generate the ESP lookup from the same calibration table as the dashboard."""
import json
from pathlib import Path

Import("env")
root = Path(env.subst("$PROJECT_DIR"))
offsets = json.loads((root.parent / "packages/backend/convex/lib/temperatureOffsets.json").read_text())
header = Path(env.subst("$BUILD_DIR")) / "generated" / "temperature_offset.h"
header.parent.mkdir(parents=True, exist_ok=True)
lines = ["#pragma once", "#include <Arduino.h>", "inline float temperatureOffset(const String& id) {"]
for sensor, offset in offsets.items():
    assert len(sensor) == 12 and all(ch in "0123456789abcdef" for ch in sensor)
    lines.append(f'  if (id == "{sensor}") return {float(offset)}f;')
lines.extend(["  return 0.0f;", "}"])
content = "\n".join(lines) + "\n"
if not header.exists() or header.read_text() != content:
    header.write_text(content)
env.Append(CPPPATH=[str(header.parent)])
