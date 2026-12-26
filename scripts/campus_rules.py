#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""湖南大学教学楼简称 → 校区归类规则（fail-closed）。

依据校方《课表中各教学楼教室的简称说明》：
- 南校区：复 / 中 / 北 / 东 / 综 / 研，及天马、演播厅、逸夫楼
- 财院校区：水 / 梯 / 二 / 电
- 科创港校区：科教 / 科创港

未知地点返回空串，不默认南校区。
"""
from __future__ import annotations

import re

CAMPUS_SOUTH_NAME = "南校区"
CAMPUS_CAIYUAN_NAME = "财院校区"
CAMPUS_KCG_NAME = "科创港校区"
CAMPUSES = (CAMPUS_SOUTH_NAME, CAMPUS_CAIYUAN_NAME, CAMPUS_KCG_NAME)
CAMPUS_NONE = ""
NO_PLACE_TOKENS = ("", "待定")

ROOM_MODIFIER = re.compile(r"^\s*[（(]\s*电\s*[)）]\s*")

CAMPUS_PREFIX_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"科创港|科教", re.IGNORECASE), CAMPUS_KCG_NAME),
    (re.compile(r"^财|财院"), CAMPUS_CAIYUAN_NAME),
    (re.compile(r"^南(?:校区(?:\(天马\))?|校)?$"), CAMPUS_SOUTH_NAME),
    (re.compile(r"^[水梯二电]"), CAMPUS_CAIYUAN_NAME),
    (re.compile(r"^[中东北复综研]"), CAMPUS_SOUTH_NAME),
    (re.compile(r"^天马"), CAMPUS_SOUTH_NAME),
    (re.compile(r"^演播厅|^逸夫楼"), CAMPUS_SOUTH_NAME),
)


def campus_of_single(place: str) -> str:
    text = (place or "").strip()
    if text in NO_PLACE_TOKENS:
        return CAMPUS_NONE
    if text in CAMPUSES:
        return text
    room = ROOM_MODIFIER.sub("", text)
    for pattern, campus in CAMPUS_PREFIX_RULES:
        if pattern.search(room):
            return campus
    return CAMPUS_NONE


def campus_of(place_field: str) -> str:
    text = (place_field or "").strip()
    if text in NO_PLACE_TOKENS:
        return CAMPUS_NONE
    parts = [p.strip() for p in re.split(r"[;；\n]+", text) if p.strip() and p.strip() not in NO_PLACE_TOKENS]
    if not parts:
        return CAMPUS_NONE
    found = {campus_of_single(p) for p in parts}
    found.discard(CAMPUS_NONE)
    return next(iter(found)) if len(found) == 1 else CAMPUS_NONE
