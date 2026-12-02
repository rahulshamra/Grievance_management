import multer from "multer";
// Multer stages uploads locally; the controller transfers them to private object storage.
export const upload = multer({
  dest: "uploads/",
  limits: { fileSize: 10 * 1024 * 1024, files: 5 }
});
