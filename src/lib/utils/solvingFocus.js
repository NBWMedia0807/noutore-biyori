// 問題ページの「解き方のヒント：着眼点とよくある間違い」カード用。
// 両方とも空白以外の文字列があるときだけ表示する。

export const trimmedQuizText = (value) => (typeof value === 'string' ? value.trim() : '');

export const getSolvingFocusContent = (doc) => {
  const solvingFocusPoint = trimmedQuizText(doc?.solvingFocusPoint);
  const commonMistake = trimmedQuizText(doc?.commonMistake);
  if (!solvingFocusPoint || !commonMistake) return null;
  return { solvingFocusPoint, commonMistake };
};
