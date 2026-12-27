#!/bin/bash
# one city from start to end:  tools/gujarat/make.sh <city> <cache dir> <index dir>
set -e; D="$(cd "$(dirname "$0")" && pwd)"; python3 "$D/fetch.py" "$1" "$2" "$3"; rm -f "$2/$1/plots.json"
python3 "$D/build.py" "$1" "$2"; python3 "$D/places.py" "$1" "$2"; python3 "$D/build.py" "$1" "$2"; python3 "$D/pack.py"
