-- Deleting a course removes it from its degrees (#2417). "CourseDegree_degreeCourseId_fkey" stays
-- restrict: a degree that still has courses cannot be deleted.
alter table "public"."CourseDegree" drop constraint "CourseDegree_courseId_fkey",
  add constraint "CourseDegree_courseId_fkey"
  foreign key ("courseId")
  references "public"."Course"
  ("id") on update restrict on delete cascade;
