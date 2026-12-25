/**
 * The emulator makes new scratch images for every blended or scaled sprite and
 * throws them away at once. On some graphics chips that costs milliseconds
 * each, far more than the drawing. So keep discarded images and hand them back
 * when one of the same shape is asked for.
 *
 * What is drawn does not change. Old contents cannot show through, because the
 * emulator's graphics layer (wgpu) clears or overwrites every new image itself.
 */
(() => {
  const gl = globalThis.WebGL2RenderingContext?.prototype;
  if (!gl) return;
  const KEEP = 64; // discarded images kept per shape
  const MAX_PIXELS = 1024 * 1024; // leave large images alone
  const real = Object.fromEntries(["texStorage2D", "bindTexture", "framebufferTexture2D", "deleteTexture",
    "renderbufferStorageMultisample", "bindRenderbuffer", "framebufferRenderbuffer", "deleteRenderbuffer"].map((k) => [k, gl[k]]));

  const stands = new WeakMap(); // handle the page holds -> { image, shape }
  const actual = (handle) => (handle && stands.get(handle)?.image) ?? handle;
  const spare = new WeakMap(); // context -> Map(shape -> images)
  const spares = (ctx, shape) => {
    if (!spare.has(ctx)) spare.set(ctx, new Map());
    const all = spare.get(ctx);
    if (!all.has(shape)) all.set(shape, []);
    return all.get(shape);
  };
  const discard = (ctx, handle, destroy) => {
    const stand = handle && stands.get(handle);
    if (!stand) return destroy.call(ctx, handle);
    stands.delete(handle);
    if (stand.image !== handle) destroy.call(ctx, handle);
    const list = spares(ctx, stand.shape);
    if (list.length < KEEP) list.push(stand.image);
    else destroy.call(ctx, stand.image);
  };

  // Textures
  const bound = new WeakMap(); // context -> handle last bound to TEXTURE_2D
  gl.bindTexture = function (target, handle) {
    if (target === this.TEXTURE_2D) bound.set(this, handle);
    return real.bindTexture.call(this, target, actual(handle));
  };
  gl.texStorage2D = function (target, levels, format, width, height) {
    const handle = target === this.TEXTURE_2D && width * height <= MAX_PIXELS ? bound.get(this) : null;
    if (!handle) return real.texStorage2D.call(this, target, levels, format, width, height);
    const shape = `t ${levels} ${format} ${width} ${height}`;
    const image = spares(this, shape).pop();
    stands.set(handle, { image: image ?? handle, shape });
    if (image) real.bindTexture.call(this, target, image);
    else real.texStorage2D.call(this, target, levels, format, width, height);
  };
  gl.framebufferTexture2D = function (target, attachment, kind, handle, level) {
    return real.framebufferTexture2D.call(this, target, attachment, kind, actual(handle), level);
  };
  gl.deleteTexture = function (handle) { discard(this, handle, real.deleteTexture); };

  // Antialiasing buffers
  const boundBuffer = new WeakMap();
  gl.bindRenderbuffer = function (target, handle) {
    boundBuffer.set(this, handle);
    return real.bindRenderbuffer.call(this, target, actual(handle));
  };
  gl.renderbufferStorageMultisample = function (target, samples, format, width, height) {
    const handle = width * height <= MAX_PIXELS ? boundBuffer.get(this) : null;
    if (!handle) return real.renderbufferStorageMultisample.call(this, target, samples, format, width, height);
    const shape = `r ${samples} ${format} ${width} ${height}`;
    const image = spares(this, shape).pop();
    stands.set(handle, { image: image ?? handle, shape });
    if (image) real.bindRenderbuffer.call(this, target, image);
    else real.renderbufferStorageMultisample.call(this, target, samples, format, width, height);
  };
  gl.framebufferRenderbuffer = function (target, attachment, kind, handle) {
    return real.framebufferRenderbuffer.call(this, target, attachment, kind, actual(handle));
  };
  gl.deleteRenderbuffer = function (handle) { discard(this, handle, real.deleteRenderbuffer); };
})();
