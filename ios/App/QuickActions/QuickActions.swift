import SwiftUI
import WidgetKit

struct QuickEntry: TimelineEntry { let date = Date() }
struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> QuickEntry { QuickEntry() }
    func getSnapshot(in context: Context, completion: @escaping (QuickEntry) -> Void) {
        completion(QuickEntry())
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<QuickEntry>) -> Void) {
        completion(Timeline(entries: [QuickEntry()], policy: .never))
    }
}

@main
struct QuickActions: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FitTrackActions", provider: Provider()) { _ in
            VStack(alignment: .leading, spacing: 12) {
                Text("FitTrack").font(.headline)
                HStack {
                    action("Workouts", "dumbbell.fill", "workouts", .blue)
                    action("Nutrition", "fork.knife", "nutrition", .mint)
                }
            }.containerBackground(.background, for: .widget)
        }
        .configurationDisplayName("FitTrack")
        .description("Open your workouts or food diary.")
        .supportedFamilies([.systemMedium])
    }

    private func action(_ label: String, _ icon: String, _ page: String, _ color: Color) -> some View {
        Link(destination: URL(string: "fittrack-action://" + page)!) {
            VStack(spacing: 6) {
                Image(systemName: icon).foregroundStyle(color)
                Text(label).font(.subheadline.bold()).minimumScaleFactor(0.75).lineLimit(1)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(color.opacity(0.13), in: RoundedRectangle(cornerRadius: 16))
        }
    }
}
