// 固定されたオリジナル画像だけを許可。クライアントから任意の画像URLは受け取らない。
const stampLabels = {"stamp:cat-01": "ありがとう", "stamp:cat-02": "了解！", "stamp:cat-03": "いいね！", "stamp:cat-04": "おつかれさま", "stamp:cat-05": "おはよう", "stamp:cat-06": "こんにちは", "stamp:cat-07": "よろしく", "stamp:cat-08": "おめでとう", "stamp:cat-09": "がんばって", "stamp:cat-10": "すみません", "stamp:cat-11": "すごい！", "stamp:cat-12": "おやすみ", "stamp:cat-13": "OKです", "stamp:cat-14": "承知しました", "stamp:cat-15": "確認します", "stamp:cat-16": "対応完了", "stamp:cat-17": "助かります！", "stamp:cat-18": "素敵です", "stamp:cat-19": "共感です", "stamp:cat-20": "ぜひぜひ", "stamp:cat-21": "楽しみ！", "stamp:cat-22": "最高！", "stamp:cat-23": "なるほど", "stamp:cat-24": "拍手"} as Record<string,string>;
export const socialStamps = Object.keys(stampLabels);
export const isSocialStamp = (value:unknown):value is string => typeof value==='string'&&socialStamps.includes(value);
export function socialStampPath(id:string,still=false){return isSocialStamp(id)?'/stamps/social/'+id.slice(6)+(still?'.png':'.gif'):'';}
export function reactionLabel(id:string){return isSocialStamp(id)?'ねこスタンプ '+stampLabels[id]:id;}
export const socialEmoji = [
 '👍','❤️','😍','🥰','😊','😂','👏','🙌','🎉','🔥','😮','🤔','😢','🙏','💪','✨','💯','😎','🤝','💖','🙂','🫶',
 '🚀','💡','🏆','💼','📈','🎯','✅','⭐','🌟','💎','☀️','🌈','🎊','🍀','🤩','💐','🎁','📣','✌️','💫',
 '☕','🍰','🍕','🍙','🍜','🍣','🍺','🥂','🍷','🎂','🌸','🌻','🍵','🍓','🐶','🐱','🐾','🎵','🕊️','🌿',
 '😀','😃','😄','😁','😆','😅','🤣','😉','😇','🙃','😋','😛','😜','🤪','😝','🤗','🫡','🤭','🫢','😌','😴','😵‍💫','🥳','🤯','😲','🥹','😳','😬','🙄','😤','😡','🥺','😭','😱','🤫','🤓','🧐','👀','👋','🤚','👌','🤞','🤟','🤘','🤙','👊','✊','🙇','🧡','💛','💚','💙','💜','🤍','🤎','💕','💞','💓','💗','💝','💘','💔','🫂','🧠','📝','📚','📌','📅','🕐','📷','🎬','🎧','🌙','🌊','🍎','🍇','🍊','🍫','🍦','🍿','🍔','🥐','🥗','🍱','🐼','🐻','🐰','🐥','🐯','🦊','🐬','🦋','🐢','🪴','🌷','🌹','🏕️','🚗','✈️','🗺️','🏠','🛠️','⚡',
] as const;
