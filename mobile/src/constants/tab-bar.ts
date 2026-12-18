// 下のタブバーの高さ。中身は 64、下の余白はホームインジケータか 14 の大きい方。
// 広告シートはこの高さで止めて、タブバーに重ねない。
export function appTabBarHeight(bottomInset: number) {
  return 70 + Math.max(bottomInset, 14);
}
