/* Shared by the Web importer and the offline mini-tool. Keep the ES2017 container baseline. */
(function (root) {
  'use strict';
  function split(text) {
    var limit = 3000, parts = [], start = 0;
    while (start < text.length) {
      var end = Math.min(start + limit, text.length);
      if (end < text.length) {
        var slice = text.slice(start, end);
        var breaks = /\n\s*\n|[.!?。！？](?:\s+|$)/g, match, last = 0;
        while ((match = breaks.exec(slice))) last = breaks.lastIndex;
        var word = slice.lastIndexOf(' ');
        if (last >= 500) end = start + last;
        else if (word > 0) end = start + word + 1;
        else if (/[\uD800-\uDBFF]/.test(text.charAt(end - 1))) end--;
      }
      var part = text.slice(start, end).trim();
      if (part) parts.push(part);
      start = end;
    }
    return parts;
  }
  root.LingoGrabPassages = {split: split};
})(window);
