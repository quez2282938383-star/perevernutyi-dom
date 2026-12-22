import type { ImageSource } from 'expo-image';

export const IMAGES = {
  logo: require('../../assets/images/logo_round.png'),
  house_day_hero: require('../../assets/images/house_day_hero.jpg'),
  attraction_house_card: require('../../assets/images/attraction_house_card.jpg'),
  tunnel: require('../../assets/images/tunnel.jpg'),
  house_night: require('../../assets/images/house_night.jpg'),
  room_bedroom: require('../../assets/images/room_bedroom.jpg'),
  room_stairs: require('../../assets/images/room_stairs.jpg'),
  room_living: require('../../assets/images/room_living.jpg'),
  room_kitchen: require('../../assets/images/room_kitchen.jpg'),
  room_hallway: require('../../assets/images/room_hallway.jpg'),
  room_bathroom: require('../../assets/images/room_bathroom.jpg'),
  room_workshop: require('../../assets/images/room_workshop.jpg'),
} satisfies Record<string, ImageSource | number>;

export type ImageKey = keyof typeof IMAGES;

/** Вертикальное смещение кадра, чтобы обрезка совпадала с макетом. */
export const IMAGE_POSITION: Partial<Record<ImageKey, `${number}%`>> = {};

export function isImageKey(key: string): key is ImageKey {
  return key in IMAGES;
}
