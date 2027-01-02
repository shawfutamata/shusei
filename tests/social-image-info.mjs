import assert from 'node:assert/strict';
import { socialImageHeader, SOCIAL_IMAGE_HEADER_LIMIT } from '../db/social-image-info.ts';
import { images } from './social-image-info-fixtures.mjs';
for (const {name,mime,width,height,bytes} of images) {
  assert.deepEqual(socialImageHeader(bytes),{mime,width,height},name);
  for (let n=0;n<bytes.length;n++) assert.doesNotThrow(()=>socialImageHeader(bytes.subarray(0,n)),name+' truncated at '+n);
}
assert.equal(socialImageHeader(Buffer.from('not image')),null);
assert.deepEqual(socialImageHeader(Buffer.from([255,216,255,0xe0,255,255])),{mime:'image/jpeg'});
const png=Buffer.from(images[0].bytes);png.writeUInt32BE(0,16);assert.deepEqual(socialImageHeader(png),{mime:'image/png'});
const webp=Buffer.from(images.find(x=>x.name==='webp-lossy').bytes);webp.writeUInt32LE(0xffffffff,16);assert.deepEqual(socialImageHeader(webp),{mime:'image/webp'});
// JPEGヘッダのSOFが範囲外なら寸法は付けない。未知の数値を補わない。
const app=Buffer.alloc(65537);app[0]=255;app[1]=0xe1;app.writeUInt16BE(65535,2);
const delayed=Buffer.concat([Buffer.from([255,216]),app,app,app,app,app,images[1].bytes.subarray(2)]);
assert.deepEqual(socialImageHeader(delayed.subarray(0,SOCIAL_IMAGE_HEADER_LIMIT)),{mime:'image/jpeg'});
assert.deepEqual(socialImageHeader(delayed),{mime:'image/jpeg',width:40,height:30});
console.log('PASS image header dimensions',images.length,'formats/variants + truncation checks');
