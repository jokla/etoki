import { definePainters } from 'etoki';

export default definePainters({
  sheet: async (data: { image: string }, openFile) => {
    const image = await createImageBitmap(await openFile(data.image));
    return {
      ready: async () => undefined,
      draw(ctx, box) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, box.x, box.y, box.width, box.height);
      },
      close: () => image.close(),
    };
  },
});
