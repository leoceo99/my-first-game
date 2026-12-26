// 인물·장소·퀘스트 데이터 모음 (초안). 파일이 늘면 여기에 한 줄씩 더한다.
import wellSquare from '../../../data/places/test/well_square.json';
import elderHouse from '../../../data/places/test/elder_house.json';
import elderSecret from '../../../data/quests/test/elder_secret.json';
import type { PlaceDef, QuestDef } from './types';

const byId = <T extends { id: string }>(list: T[]) => Object.fromEntries(list.map((x) => [x.id, x]));
export const PLACES: Record<string, PlaceDef> = byId([wellSquare, elderHouse] as PlaceDef[]);
export const QUESTS: Record<string, QuestDef> = byId([elderSecret] as QuestDef[]);
