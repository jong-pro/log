-- paifuvision no longer keeps the broadcast in its bucket (the Ask page plays it from YouTube),
-- so a submission names no video file.
alter table paifuvision.videos drop column if exists video_object;
