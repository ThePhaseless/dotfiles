/*
    Based on org.kde.ksysguard.linechart and org.kde.ksysguard.colorgrid
    SPDX-FileCopyrightText: 2019 Arjen Hiemstra <ahiemstra@heimr.nl>
    SPDX-FileCopyrightText: 2022 Kai Uwe Broulik <kde@broulik.de>
    SPDX-License-Identifier: LGPL-2.0-or-later
*/
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2

import org.kde.kirigami as Kirigami
import org.kde.ksysguard.sensors as Sensors
import org.kde.ksysguard.faces as Faces
import org.kde.ksysguard.formatter as Formatter

// Charted sensors are the high priority ones, text lines the low priority ones.
// Up to 4 charted sensors draw a line chart behind the text, more draw squares beside it.
Faces.CompactSensorFace {
    id: root

    readonly property var charted: controller.highPrioritySensorIds
    readonly property bool squares: charted.length > 4

    // Rounded values with short units: the stock formatter is too wide for a panel.
    function shortValue(value, unit, fallback) {
        const number = value ?? 0
        switch (unit) {
        case Formatter.Units.UnitPercent:
            return Math.round(number) + "%"
        case Formatter.Units.UnitCelsius:
            return Math.round(number) + "°C"
        case Formatter.Units.UnitByte:
        case Formatter.Units.UnitByteRate: {
            const units = ["B", "KB", "MB", "GB", "TB"]
            let scaled = number
            let i = 0
            while (Math.round(scaled) >= 1000 && i < units.length - 1) {
                scaled /= 1024
                ++i
            }
            return scaled.toLocaleString(Qt.locale(), "f", i > 0 && scaled < 9.95 ? 1 : 0) + " " + units[i] + (unit === Formatter.Units.UnitByteRate ? "/s" : "")
        }
        }
        return fallback
    }

    TextMetrics {
        id: widest
        font: Kirigami.Theme.smallFont
        text: "999 MB"
    }

    TextMetrics {
        id: widestShort
        font: Kirigami.Theme.smallFont
        text: "100°C"
    }

    TextMetrics {
        id: widestRate
        font: Kirigami.Theme.smallFont
        text: "999 MB/s"
    }

    Layout.minimumWidth: horizontalFormFactor ? textColumn.x + textColumn.implicitWidth + Kirigami.Units.smallSpacing : defaultMinimumSize
    Layout.preferredWidth: horizontalFormFactor ? Layout.minimumWidth : -1
    Layout.maximumWidth: horizontalFormFactor ? Layout.minimumWidth : -1

    contentItem: Item {
        Loader {
            anchors.fill: parent
            anchors.leftMargin: title.width
            active: !root.squares
            sourceComponent: LineChart {
                controller: root.controller
                opacity: 0.6
            }
        }

        Item {
            id: title
            width: titleLabel.implicitHeight
            height: parent.height

            QQC2.Label {
                id: titleLabel
                anchors.centerIn: parent
                rotation: -90
                text: root.controller.title
                textFormat: Text.PlainText
                font.family: Kirigami.Theme.smallFont.family
                font.pointSize: Kirigami.Theme.smallFont.pointSize * 0.85
                opacity: 0.7
            }
        }

        GridLayout {
            id: grid
            x: title.width
            visible: root.squares
            width: height
            height: parent.height
            columns: Math.ceil(Math.sqrt(root.charted.length))
            columnSpacing: 1
            rowSpacing: 1

            Repeater {
                model: root.squares ? root.charted : []

                Rectangle {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    color: Qt.alpha(Kirigami.Theme.textColor, 0.15)

                    Rectangle {
                        anchors.fill: parent
                        color: root.colorSource.map[modelData] ?? Kirigami.Theme.highlightColor
                        opacity: core.value / 100
                    }

                    Sensors.Sensor {
                        id: core
                        sensorId: modelData
                        updateRateLimit: root.controller.updateRateLimit
                    }
                }
            }
        }

        ColumnLayout {
            id: textColumn
            x: title.width + (root.squares ? grid.width + Kirigami.Units.smallSpacing : 0)
            anchors.verticalCenter: parent.verticalCenter
            spacing: 0

            Repeater {
                model: root.controller.lowPrioritySensorIds

                RowLayout {
                    spacing: Kirigami.Units.smallSpacing

                    QQC2.Label {
                        text: root.controller.sensorLabels[modelData] ?? ""
                        visible: text.length > 0
                        color: root.colorSource.map[modelData] ?? Kirigami.Theme.textColor
                        font: Kirigami.Theme.smallFont
                        textFormat: Text.PlainText
                    }
                    QQC2.Label {
                        Layout.fillWidth: true
                        // Reserve room for the longest value so the panel does not shift.
                        Layout.minimumWidth: {
                            switch (line.unit) {
                            case Formatter.Units.UnitPercent:
                            case Formatter.Units.UnitCelsius:
                                return Math.ceil(widestShort.advanceWidth)
                            case Formatter.Units.UnitByteRate:
                                return Math.ceil(widestRate.advanceWidth)
                            }
                            return Math.ceil(widest.advanceWidth)
                        }
                        horizontalAlignment: Text.AlignRight
                        text: root.shortValue(line.value, line.unit, line.formattedValue)
                        font: Kirigami.Theme.smallFont
                        textFormat: Text.PlainText
                    }

                    Sensors.Sensor {
                        id: line
                        sensorId: modelData
                        updateRateLimit: root.controller.updateRateLimit
                    }
                }
            }
        }
    }
}
