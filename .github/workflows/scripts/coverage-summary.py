#!/usr/bin/env python3
"""Coverage as a Markdown table for the job summary (a report, not a gate).

  coverage-summary.py jacoco <jacoco.xml>             server: total + per area (business/sheets, ...)
  coverage-summary.py istanbul <coverage-summary.json> UI: total
"""
import json
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict

PREFIX = "de/halbmann/sam"


def pct(covered, missed):
    total = covered + missed
    return f"{100 * covered / total:.1f} %" if total else "–"


def counters(element):
    result = {}
    for counter in element.findall("counter"):
        result[counter.get("type")] = (int(counter.get("covered")), int(counter.get("missed")))
    return result


def jacoco(path):
    report = ET.parse(path).getroot()
    areas = defaultdict(lambda: defaultdict(lambda: [0, 0]))
    for package in report.findall("package"):
        name = package.get("name").removeprefix(PREFIX).lstrip("/") or "(root)"
        parts = name.split("/")
        # business/<domain> per domain, everything else by its top-level package
        area = "/".join(parts[:2]) if parts[0] == "business" and len(parts) > 1 else parts[0]
        for kind, (covered, missed) in counters(package).items():
            areas[area][kind][0] += covered
            areas[area][kind][1] += missed

    total = counters(report)
    print("### Server coverage (JaCoCo)\n")
    print("| Area | Lines | Branches |")
    print("|---|---:|---:|")
    print(f"| **total** | **{pct(*total['LINE'])}** | **{pct(*total.get('BRANCH', (0, 0)))}** |")
    for area in sorted(areas):
        c = areas[area]
        print(f"| `{area}` | {pct(*c['LINE'])} | {pct(*c['BRANCH'])} |")
    print("\nFull report: the `server-coverage` artifact of this run.")


def istanbul(path):
    total = json.load(open(path, encoding="utf-8"))["total"]
    print("### UI coverage (Vitest)\n")
    print("| Lines | Statements | Branches | Functions |")
    print("|---:|---:|---:|---:|")
    print("| " + " | ".join(f"{total[k]['pct']:.1f} %" for k in ("lines", "statements", "branches", "functions")) + " |")
    print("\nFull report: the `ui-coverage` artifact of this run.")


if __name__ == "__main__":
    {"jacoco": jacoco, "istanbul": istanbul}[sys.argv[1]](sys.argv[2])
