#!/bin/bash
# 의원 명단부터 상황판 자료까지 전부 새로 받는다 (탈당·보궐선거 뒤, 또는 "갱신해줘" 할 때 내 컴퓨터에서)
# 여론조사·예비후보·예상 의석은 매일 아침 자동으로도 갱신됨(.github/workflows/update.yml)
cd "$(dirname "$0")"
# 매일 자동으로 올라간 자료를 먼저 받아 둠(안 받으면 나중에 올릴 때 막힘). 내 파일과 겹치면 아무것도 바꾸지 않고 멈춤
git pull --ff-only || { echo "자동 갱신분을 받지 못해 멈췄어요. git status 를 먼저 확인하세요."; exit 1; }
python3 scripts/fetch_members.py && python3 scripts/fetch_sns.py && python3 scripts/build_data.py && python3 scripts/build_results.py \
 && python3 scripts/build_outlook.py && python3 scripts/build_trend.py && python3 scripts/build_local.py && python3 scripts/build_primary.py \
 && python3 scripts/fetch_polls.py && python3 scripts/fetch_candidates.py && python3 scripts/build_board.py && node scripts/build_timeline.js \
 && python3 scripts/fetch_bills.py && python3 scripts/fetch_news.py --since 2026-10-01 && python3 scripts/build_changes.py
