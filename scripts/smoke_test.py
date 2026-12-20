"""Smoke test script for deployed Gantavya API and Web URLs."""

import argparse
import json
import sys
import urllib.error
import urllib.request


def _request(
    url: str,
    *,
    method: str = "GET",
    payload: dict[str, object] | None = None,
) -> tuple[int, str]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if payload is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return int(resp.status), resp.read().decode("utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Smoke test deployed Gantavya URLs.")
    parser.add_argument("--api-url", required=True, help="Deployed API base URL")
    parser.add_argument("--web-url", required=True, help="Deployed Web base URL")
    parser.add_argument(
        "--route-slug",
        default="sealdah-to-example-toto-stand",
        help="Route page slug to verify on the web app",
    )
    args = parser.parse_args(argv)

    api_base = args.api_url.rstrip("/")
    web_base = args.web_url.rstrip("/")

    # 1. API /health
    status, health_body = _request(f"{api_base}/health")
    health_json = json.loads(health_body)
    if status != 200 or not health_json.get("ok"):
        print(f"FAIL /health: status={status} body={health_body}", file=sys.stderr)
        return 1
    print(f"PASS /health -> {health_json}")

    # 2. API search
    search_payload: dict[str, object] = {
        "origin": {"lat": 22.5697, "lng": 88.3704},
        "destination": {"lat": 22.5839, "lng": 88.3426},
        "preference": "cheapest",
        "group_size": 1,
        "lang": "en",
    }
    status, search_body = _request(
        f"{api_base}/api/v1/journeys/search",
        method="POST",
        payload=search_payload,
    )
    search_json = json.loads(search_body)
    if status != 200 or not search_json.get("journeys"):
        print(f"FAIL search: status={status} body={search_body}", file=sys.stderr)
        return 1
    print(f"PASS /api/v1/journeys/search -> {len(search_json['journeys'])} journeys")

    # 3. Web /route/[slug]
    route_url = f"{web_base}/route/{args.route_slug}"
    status, route_html = _request(route_url)
    if status != 200 or "<html" not in route_html.lower():
        print(f"FAIL {route_url}: status={status}", file=sys.stderr)
        return 1
    print(f"PASS {route_url}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except urllib.error.URLError as exc:
        print(f"Smoke test error: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
