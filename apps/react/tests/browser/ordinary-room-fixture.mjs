import { createAllocatedNormalLotteryRoom } from '../helpers/normal-lottery-room.mjs';

export async function installOrdinaryRoom(page, roomId, cars = 4) {
  const room = createAllocatedNormalLotteryRoom({ cars });
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
  }, { key: `sanpo-react:v1:${roomId}:room`, value: room });
  return room;
}
