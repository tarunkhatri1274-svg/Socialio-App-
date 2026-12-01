import React from "react";
import { View, Text, Image, TouchableOpacity, StyleSheet } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import FA5Icon from "react-native-vector-icons/FontAwesome5";

// ─────────────────────────────────────────────────────────────────────────
// Combined profile grid: image, video and text posts together.
//   - image / carousel / video → small square tile (3 per row)
//   - text                     → large card spanning the whole row, with its
//                                images/videos in a strip under the text
// Used by ProfilePage.js and UserProfileView.js.
// ─────────────────────────────────────────────────────────────────────────

const isTextPost  = (p) => p?.postType === "text";
const isVideoPost = (p) => p?.postType === "video";
const isImagePost = (p) => p?.postType === "image" || p?.postType === "carousel";
const hasMedia    = (p) => !!p?.media?.some((m) => m?.url);

// Same rules as the separate tabs: text posts always show, others need media.
const isShowable = (p) =>
  isTextPost(p) || ((isImagePost(p) || isVideoPost(p)) && hasMedia(p));

// Squares go 3 per row. A half-filled row is topped up by later squares even
// if a text card comes in between, so the grid never has holes in the middle.
function buildRows(list) {
  const rows = [];
  let openRow = null;
  for (const post of list) {
    if (isTextPost(post)) {
      rows.push({ key: post._id, text: post });
      continue;
    }
    if (!openRow || openRow.tiles.length === 3) {
      openRow = { key: post._id, tiles: [] };
      rows.push(openRow);
    }
    openRow.tiles.push(post);
  }
  return rows;
}

function timeAgo(date) {
  const secs = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (Number.isNaN(secs)) return "";
  if (secs < 60) return "Just now";
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  if (secs < 604800) return `${Math.floor(secs / 86400)}d ago`;
  return new Date(date).toLocaleDateString();
}

function MediaThumb({ m, isVideo, VideoThumb }) {
  return (
    <View style={s.fill} pointerEvents="none">
      {isVideo
        ? <VideoThumb video={{ media: [m] }} style={s.fill} />
        : <Image source={{ uri: m.url }} style={s.fill} resizeMode="cover" />}
    </View>
  );
}

function PlayBadge() {
  return (
    <View style={[s.badge, s.bottomRight]}>
      <FA5Icon name="play" solid size={9} color="#fff" />
    </View>
  );
}

function SquareTile({ post, onPress, VideoThumb }) {
  const items = post.media.filter((m) => m?.url);
  const first = items[0];
  const isVideo = isVideoPost(post) || first.type === "video";

  return (
    <TouchableOpacity style={s.square} onPress={onPress} activeOpacity={0.9}>
      {/* a video post may carry its thumbnail on the post itself */}
      {isVideoPost(post) ? (
        <View style={s.fill} pointerEvents="none">
          <VideoThumb video={post} style={s.fill} />
        </View>
      ) : (
        <MediaThumb m={first} isVideo={isVideo} VideoThumb={VideoThumb} />
      )}
      {isVideo && <PlayBadge />}
      {items.length > 1 && (
        <View style={[s.badge, s.topRight]}><Text style={s.badgeText}>1/{items.length}</Text></View>
      )}
      {post.isCollab && (
        <View style={[s.badge, s.topLeft]}><Text style={s.badgeText}>🤝</Text></View>
      )}
    </TouchableOpacity>
  );
}

function TextCard({ post, onPress, VideoThumb }) {
  const text = post.text?.trim();
  const items = (post.media || []).filter((m) => m?.url);
  const shown = items.slice(0, 2);
  const extra = items.length - shown.length;

  return (
    <TouchableOpacity style={s.card} onPress={onPress} activeOpacity={0.9}>
      {post.isCollab && (
        <View style={s.cardCollab}><Text style={s.cardCollabText}>🤝 Collab</Text></View>
      )}
      {!!text && <Text style={s.text} numberOfLines={4}>{text}</Text>}

      {shown.length > 0 && (
        <View style={s.strip}>
          {shown.map((m, i) => (
            <View key={i} style={s.stripBox}>
              <MediaThumb m={m} isVideo={m.type === "video"} VideoThumb={VideoThumb} />
              {m.type === "video" && <PlayBadge />}
              {i === shown.length - 1 && extra > 0 && (
                <View style={[s.badge, s.topRight]}><Text style={s.badgeText}>+{extra}</Text></View>
              )}
            </View>
          ))}
        </View>
      )}

      <Text style={s.time}>{timeAgo(post.createdAt)}</Text>
    </TouchableOpacity>
  );
}

export default function AllPostsGrid({
  posts,
  navigation,
  ownerUserId,
  returnTabKey,    // AsyncStorage key that remembers the tab
  returnPostKey,   // AsyncStorage key that remembers the tapped post
  itemRefs,        // used by the screen to scroll back to that post
  VideoThumb,      // the screen's VideoGridThumb component
}) {
  const list = (posts || []).filter(isShowable);

  if (!list.length) return <Text style={s.empty}>No posts yet</Text>;

  const open = async (post) => {
    await AsyncStorage.setItem(returnTabKey, "all");
    await AsyncStorage.setItem(returnPostKey, post._id);

    if (isTextPost(post)) {
      navigation.navigate("TextPost", { post, allPosts: list.filter(isTextPost) });
    } else if (isVideoPost(post)) {
      navigation.navigate("ProfileReel", {
        video: post, allVideos: list.filter(isVideoPost), ownerUserId,
      });
    } else {
      navigation.navigate("PostDetail", { post, allPosts: list.filter(isImagePost) });
    }
  };

  // collapsable={false} keeps the View on Android so it can be measured
  const setRef = (id) => (el) => { itemRefs.current[id] = el; };

  return (
    <View>
      {buildRows(list).map((row) =>
        row.text ? (
          <View key={row.key} ref={setRef(row.text._id)} collapsable={false} style={s.cardWrap}>
            <TextCard post={row.text} onPress={() => open(row.text)} VideoThumb={VideoThumb} />
          </View>
        ) : (
          <View key={row.key} style={s.row}>
            {row.tiles.map((post) => (
              <View key={post._id} ref={setRef(post._id)} collapsable={false} style={s.cell}>
                <SquareTile post={post} onPress={() => open(post)} VideoThumb={VideoThumb} />
              </View>
            ))}
          </View>
        )
      )}
    </View>
  );
}

const s = StyleSheet.create({
  empty: { textAlign: "center", padding: 30, color: "gray" },
  row: { flexDirection: "row" },
  cell: { width: `${100 / 3}%`, aspectRatio: 1, padding: 3 },
  square: { flex: 1, borderRadius: 12, overflow: "hidden", backgroundColor: "#efefef" },
  fill: { width: "100%", height: "100%" },

  badge: { position: "absolute", backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 20, paddingHorizontal: 6, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  topRight: { top: 5, right: 5 },
  topLeft: { top: 5, left: 5 },
  bottomRight: { bottom: 5, right: 5 },

  cardWrap: { padding: 3 },
  card: { minHeight: 150, gap: 10, padding: 14, borderWidth: 1.5, borderColor: "#e2e2e2", borderRadius: 18, backgroundColor: "#fff" },
  cardCollab: { alignSelf: "flex-start", backgroundColor: "#f0f0f0", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 2 },
  cardCollabText: { fontSize: 11, fontWeight: "700", color: "#555" },
  text: { fontSize: 14, lineHeight: 21, color: "#111" },
  strip: { flexDirection: "row", gap: 6 },
  stripBox: { flex: 1, height: 140, borderRadius: 12, overflow: "hidden", backgroundColor: "#f0f0f0" },
  time: { marginTop: "auto", fontSize: 11, color: "#999" },
});