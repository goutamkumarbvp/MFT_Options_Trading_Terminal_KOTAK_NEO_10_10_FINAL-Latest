// Photos and scans for an AI that is asked directly: it gets them as pictures inside the question.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Text.RegularExpressions;

namespace PageSetter
{
    static class Photo
    {
        public const int Most = 20, Room = 16000000;                            // pictures of one question, and all their letters
        const int side = 2048;                                                  // no AI looks at more of a picture

        /// <summary>The pictures in a file, as "data:" addresses: a photo, the pages of a scan. None when it is something else.</summary>
        public static List<string> Read(string path)
        {
            List<string> all = new List<string>();
            string kind = Path.GetExtension(path).ToLowerInvariant();
            if (kind == ".webp") all.Add(Data("webp", File.ReadAllBytes(path)));        // Windows itself cannot open these
            else if (kind == ".pdf")
                foreach (KeyValuePair<byte[], int> page in new Pdf(File.ReadAllBytes(path)).Scans())
                {
                    if (page.Key == null) return new List<string>();            // this one the AI would not get to see
                    Add(all, page.Key, page.Value);
                    if (all.Count > Most) break;
                }
            else if (Regex.IsMatch(kind, "^\\.(jpe?g|jfif|png|gif|bmp|tiff?)$")) Add(all, File.ReadAllBytes(path), -1);
            return all;
        }

        static string Data(string kind, byte[] b) { return "data:image/" + kind + ";base64," + Convert.ToBase64String(b); }

        /// <summary>Adds all pages of a picture, upright and no larger than is of use.</summary>
        /// <param name="turn">How far to the right, or -1: as the photo itself has noted it.</param>
        static void Add(List<string> all, byte[] file, int turn)
        {
            using (Image i = Image.FromStream(new MemoryStream(file)))
            {
                int pages = i.RawFormat.Guid == ImageFormat.Tiff.Guid ? i.GetFrameCount(FrameDimension.Page) : 1;
                for (int n = 0; n < pages && all.Count <= Most; n++)
                {
                    if (n > 0) i.SelectActiveFrame(FrameDimension.Page, n);
                    if (turn >= 0) i.RotateFlip((RotateFlipType)(turn / 90 % 4));
                    else if (Array.IndexOf(i.PropertyIdList, 274) >= 0) i.RotateFlip(held[i.GetPropertyItem(274).Value[0] % 9]);
                    double k = Math.Min(1, (double)side / Math.Max(i.Width, i.Height));
                    using (Bitmap b = new Bitmap(Math.Max(1, (int)(i.Width * k)), Math.Max(1, (int)(i.Height * k)), PixelFormat.Format24bppRgb))
                    {
                        using (Graphics g = Graphics.FromImage(b))
                        {
                            g.Clear(Color.White); g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                            g.DrawImage(i, new Rectangle(0, 0, b.Width, b.Height));
                        }
                        all.Add(Data("jpeg", Jpeg(b)));
                    }
                }
            }
        }

        /// <summary>Phones note how they were held in place of turning the photo: what is to be done for each of these notes.</summary>
        static readonly RotateFlipType[] held = { RotateFlipType.RotateNoneFlipNone, RotateFlipType.RotateNoneFlipNone, RotateFlipType.RotateNoneFlipX, RotateFlipType.Rotate180FlipNone, RotateFlipType.RotateNoneFlipY, RotateFlipType.Rotate90FlipX, RotateFlipType.Rotate90FlipNone, RotateFlipType.Rotate270FlipX, RotateFlipType.Rotate270FlipNone };

        static byte[] Jpeg(Bitmap b)
        {
            using (MemoryStream to = new MemoryStream())
            using (EncoderParameters p = new EncoderParameters(1))
            {
                p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 85L);
                b.Save(to, Array.Find(ImageCodecInfo.GetImageEncoders(), delegate(ImageCodecInfo c) { return c.FormatID == ImageFormat.Jpeg.Guid; }), p);
                return to.ToArray();
            }
        }
    }
}
