#pragma once
#include <QColor>
#include <QFont>
#include <QString>

// The look of the control window: its colours, its fonts and its style sheet. One meaning for each colour:
// green = running or live, amber = time is short, red = time is up or something is wrong, blue = what you have chosen.
namespace theme {

inline const QColor bg("#0c1015"), side("#10151c"), panel("#1a212b"), line("#27303c"), line2("#34404f"), field("#090c11");
inline const QColor fg("#e7ebf1"), soft("#c6cfdb"), dim("#9aa5b5"), white("#ffffff"), dark("#0c1015");
inline const QColor green("#2fbf71"), amber("#f2b134"), red("#e5484d"), blue("#2a6df4"), sky("#8cc2ff"), focus("#5aa9ff");

void prepare();   // once, before the first window

// The interface font at a pixel size. Weights: QFont::Normal, Medium, DemiBold, Bold.
QFont ui(int px, QFont::Weight w = QFont::Medium);
// The narrow font of the numbers.
QFont num(int px, QFont::Weight w = QFont::DemiBold);

QString sheet();

}  // namespace theme
