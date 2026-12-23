#!/bin/bash
# which waves of the correction are worth keeping: learned on 2021-2024, judged on the winter after
cd ~/.cache/papillon
for k in 21 42 63; do ./run.sh /code/tools/learn.mjs /d/states /d/try$k 23,0 4 3 2024 $k; ./run.sh /code/tools/skill.mjs /d/states /d/try$k every:2:2024-12-31:2025-01-08 8 4 | grep -E "day  [1357]|forecasts"; done
