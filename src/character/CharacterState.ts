import type { ReaderPoseState } from '../scene/reader';

export type CharacterState =
  | 'IDLE'
  | 'WALKING'
  | 'SITTING'
  | 'READING'
  | 'WRITING'
  | 'INTERACTING';

export function isSeatedCharacterState(state: CharacterState): boolean {
  return state === 'SITTING' || state === 'READING' || state === 'WRITING';
}

export function toReaderPoseState(state: CharacterState): ReaderPoseState {
  switch (state) {
    case 'WALKING':
      return 'walk';
    case 'SITTING':
      return 'sit';
    case 'READING':
    case 'WRITING':
      return 'read';
    case 'INTERACTING':
      return 'nod';
    case 'IDLE':
    default:
      return 'idle';
  }
}
