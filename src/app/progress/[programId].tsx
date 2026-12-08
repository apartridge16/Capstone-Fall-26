// -----------------------------------------------------------------------------
// Progress Dashboard
// -----------------------------------------------------------------------------
// Displays strength, workout volume, exercise progression, and recovery trends.
// Fetch the full program once per refresh and filter locally when changing periods.
// -----------------------------------------------------------------------------
// Imports
// -----------------------------------------------------------------------------
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { API_URL } from '../../constants/api';
// -----------------------------------------------------------------------------
// Data Types
// -----------------------------------------------------------------------------
type Point = {
    label: string;
    value: number;
};
type Series = {
    name: string;
    color: string;
    points: Point[];
    unit: string;
    rightAxis?: boolean;
    strengthAxis?: boolean;
};
type Range = 'week' | 'month' | 'full';
type Progress = {
    program_weeks: number;
    session_volume: Point[];
    lift: string;
    start: number;
    goal: number;
    completed: number;
    scheduled: number;
    logged: number;
    failed: number;
    strength: Point[];
    volume: Point[];
    exercises: {
        id: string;
        name: string;
        points: Point[];
    }[];
    recovery: {
        label: string;
        sleep: number;
        fatigue: number;
        soreness: number;
    }[];
};
// -----------------------------------------------------------------------------
// Reusable Chart Component
// -----------------------------------------------------------------------------
// Render a scrollable chart with labeled axes and selectable workout points.
function Plot({ points, unit, bars = false, goal, series }: {
    points: Point[];
    unit: string;
    bars?: boolean;
    goal?: number;
    series?: Series[];
}) {
    // Chart state and visible data series.
    const { width } = useWindowDimensions();
    const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
    const [hidden, setHidden] = useState<string[]>([]);
    const lines = series ?? [{ name: 'Value', color: '#80aaff', points, unit }];
    const labels = Array.from(new Set(lines.flatMap(line => line.points.map(p => p.label))));
    const leftValues = lines.filter(line => !line.rightAxis && !line.strengthAxis).flatMap(line => line.points.map(p => p.value));
    if (!labels.length || !leftValues.length) {
        return <Text style={s.muted}>No eligible completed workout data yet.</Text>;
    }
    // Keep enough horizontal space to read every workout label.
    // Chart dimensions and axis ranges.
    const chartWidth = Math.max(width - (series ? 110 : 125), labels.length * (series ? 76 : 62));
    const left = 0;
    const right = chartWidth;
    const top = 24;
    const bottom = series ? 324 : 244;
    const height = bottom + 46;
    const values = goal === undefined ? leftValues : [...leftValues, goal];
    const low = bars || series ? 0 : Math.max(0, Math.min(...values) * 0.95);
    const high = series ? Math.max(10, Math.ceil(Math.max(...values) / 2) * 2) : Math.max(low + 1, ...values) * 1.05;
    // Scale estimated strength separately from sleep and recovery ratings.
    const strengthValues = lines.filter(l => l.strengthAxis).flatMap(l => l.points.map(p => p.value));
    const strengthLow = Math.min(...strengthValues) * 0.95;
    const strengthHigh = Math.max(...strengthValues) * 1.05;
    const ticks = series ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4];
    const tickMax = ticks.length - 1;
    // Convert workout indices and metric values into SVG coordinates.
    const x = (i: number) => left + (i + 0.5) * (right - left) / labels.length;
    const y = (value: number, rightAxis = false, strengthAxis = false) => bottom -
        (strengthAxis ? (value - strengthLow) / Math.max(1, strengthHigh - strengthLow) : rightAxis ? value / 5 : (value - low) / (high - low)) * (bottom - top);
    // Keep the selected workout when possible; otherwise show the latest point.
    const selected = selectedLabel !== null && labels.includes(selectedLabel)
        ? labels.indexOf(selectedLabel) : labels.length - 1;
    const shortLabel = (label: string) => {
        const match = /^W(\d+) D(\d+)$/.exec(label);
        return match ? [`W${match[1]}`, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][Number(match[2]) - 1] ?? `D${match[2]}`] : [label, ''];
    };
    return (<View style={{ gap: 10 }}>
      {/* Toggle individual chart series */}
        {series && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {lines.map(line => <TouchableOpacity key={line.name} accessibilityRole="checkbox" accessibilityState={{ checked: !hidden.includes(line.name) }} style={{ backgroundColor: "#333", paddingVertical: 10, paddingHorizontal: 10, borderRadius: 8 }} onPress={() => setHidden(old => old.includes(line.name) ? old.filter(n => n !== line.name) : [...old, line.name])}>
                <Text style={{ color: hidden.includes(line.name) ? "#777" : line.color, fontSize: 15, fontWeight: "600" }}>{hidden.includes(line.name) ? "○" : "●"} {line.name} ({line.unit})</Text>
            </TouchableOpacity>)}
      </View>}
      <View style={{ flexDirection: 'row' }}>
      {/* Fixed left axis */}
    <Svg width={series ? 30 : 52} height={height}>
        {ticks.map(t => <SvgText key={t} x={series ? 26 : 47} y={y(low + (high - low) * t / tickMax) + 4} fill="#aaa" fontSize={10} textAnchor="end">
                    {Number((low + (high - low) * t / tickMax).toFixed(1)).toLocaleString()}
                </SvgText>)}
      </Svg>
      {/* Scrollable plotting area */}
    <ScrollView horizontal showsHorizontalScrollIndicator style={{ flex: 1 }}>
        <Svg width={chartWidth} height={height}>
          <Defs>
            <LinearGradient id="area" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#80aaff" stopOpacity={0.42}/>
              <Stop offset="1" stopColor="#80aaff" stopOpacity={0.02}/>
            </LinearGradient>
          </Defs>
          {ticks.map(tick => {
            const value = low + (high - low) * tick / tickMax;
            const position = y(value);
            return <React.Fragment key={tick}>
              <Line x1={left} x2={right} y1={position} y2={position} stroke="#444" strokeDasharray="4 5"/>
            </React.Fragment>;
        })}
          {labels.map((label, i) => <React.Fragment key={label}>
            <Line x1={x(i)} x2={x(i)} y1={top} y2={bottom} stroke="#444" strokeDasharray="4 6"/>
            <SvgText x={x(i)} y={bottom + 16} fill="#bbb" fontSize={11} textAnchor="middle">{shortLabel(label)[0]}</SvgText>
            <SvgText x={x(i)} y={bottom + 30} fill="#bbb" fontSize={11} textAnchor="middle">{shortLabel(label)[1]}</SvgText>
          </React.Fragment>)}
          {/* Visible series: lines, bars, and data markers */}
        {lines.filter(line => !hidden.includes(line.name)).map(line => {
            const coords = line.points.map(p => ({ x: x(labels.indexOf(p.label)), y: y(p.value, line.rightAxis, line.strengthAxis) }));
            const path = coords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
            return <React.Fragment key={line.name}>
              {!bars && !series && coords.length > 1 && <Path d={`${path} L ${coords[coords.length - 1].x} ${bottom} L ${coords[0].x} ${bottom} Z`} fill="url(#area)"/>}
              {!bars && <Path d={path} stroke={line.color} strokeWidth={2.5} strokeDasharray={line.strengthAxis ? "6 3" : undefined} fill="none"/>}
              {coords.map((p, i) => bars ? <Rect key={i} x={p.x - 12} y={p.y} width={24} height={bottom - p.y} rx={3} fill={line.color}/> : <Circle key={i} cx={p.x} cy={p.y} r={4} fill="#222" stroke={line.color} strokeWidth={2}/>)}
            </React.Fragment>;
        })}
          {/* Optional goal reference line */}
        {goal !== undefined && <React.Fragment>
            <Line x1={left} x2={right} y1={y(goal)} y2={y(goal)} stroke="#e7bd65" strokeDasharray="6 5"/>
            <SvgText x={left + 4} y={y(goal) - 5} fill="#e7bd65" fontSize={11}>Goal {goal} lb</SvgText>
          </React.Fragment>}
          {/* Selected workout marker and touch targets */}
    <Line x1={x(selected)} x2={x(selected)} y1={top} y2={bottom} stroke="#ddd" strokeDasharray="3 4"/>
          {labels.map((label, i) => <Rect key={label} x={left + i * (right - left) / labels.length} y={top} width={(right - left) / labels.length} height={bottom - top + 35} fill="transparent" onPress={() => setSelectedLabel(label)}/>)}
        </Svg>
      </ScrollView>
      {/* Fixed recovery rating axis */}
    {series && <Svg width={25} height={height}>
                {ticks.map(t => <SvgText key={t} x={5} y={y(t, true) + 4} fill="#aaa" fontSize={10}>{t}</SvgText>)}
            </Svg>}
      </View>
      {/* Selected workout values */}
    <Text style={s.muted}>Tap a workout or swipe the chart to explore.</Text>
      <Text style={s.value}>{labels[selected]} · {shortLabel(labels[selected])[1]}</Text>
      {lines.filter(line => !hidden.includes(line.name)).map(line => {
            const point = line.points.find(p => p.label === labels[selected]);
            return <Text key={line.name} style={{ color: line.color, fontSize: 26, fontWeight: "600" }}>
            {series ? `${line.name}: ` : ''}
            {point ? `${point.value.toLocaleString()} ${line.unit}` : 'No data'}
        </Text>;
        })}
    </View>);
}
// -----------------------------------------------------------------------------
// Progress Screen
// -----------------------------------------------------------------------------
export default function ProgressScreen() {
    // Route parameters and dashboard state.
    const { programId } = useLocalSearchParams<{
        programId: string;
    }>();
    const [snapshot, setSnapshot] = useState<{
        id: string;
        data: Progress;
    } | null>(null);
    const full = snapshot?.id === programId ? snapshot.data : null;
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [menu, setMenu] = useState(false);
    const [overlay, setOverlay] = useState(false);
    const [selected, setSelected] = useState('');
    const [refresh, setRefresh] = useState(0);
    // Selected time frame and period navigation.
    const [range, setRange] = useState<Range>('full');
    const [period, setPeriod] = useState(0);
    const programWeeks = full?.program_weeks ?? 1;
    // A training month represents four consecutive program weeks.
    const span = range === 'week' ? 1 : range === 'month' ? 4 : programWeeks;
    const periodCount = Math.ceil(programWeeks / span);
    const safePeriod = Math.min(period, periodCount - 1);
    const startWeek = safePeriod * span + 1;
    const endWeek = Math.min(startWeek + span - 1, programWeeks);
    // Identify chart periods so point selection resets when the range changes.
    const query = range === 'full' ? '' : `?start_week=${startWeek}&end_week=${endWeek}`;
    // --- API requests and refresh ---
    // Refresh on focus so completed workouts appear when returning to this screen.
    useFocusEffect(useCallback(() => {
        let active = true;
        setRefreshing(true);
        setError('');
        (async () => {
            try {
                const token = await SecureStore.getItemAsync('access_token');
                if (!token) {
                    router.replace('/sign-in');
                    return;
                }
                const res = await fetch(`${API_URL}/programs/${programId}/progress`, { headers: { Authorization: `Bearer ${token}` } });
                if (res.status === 401) {
                    router.replace('/sign-in');
                    return;
                }
                if (!res.ok)
                    throw new Error(`Unable to load progress (HTTP ${res.status})`);
                const result: Progress = await res.json();
                if (active) {
                    setSnapshot({ id: programId, data: result });
                    setSelected(old => result.exercises.some(e => e.id === old) ? old : result.exercises[0]?.id ?? '');
                }
            }
            catch (e) {
                if (active)
                    setError(e instanceof Error ? e.message : 'Unable to load progress');
            }
            finally {
                if (active) {
                    setLoading(false);
                    setRefreshing(false);
                }
            }
        })();
        return () => { active = false; };
    }, [programId, refresh]));
    // --- Local time frame filtering ---
    // Filter the full snapshot locally; session_volume includes every completed workout.
    const data = useMemo(() => {
        if (!full)
            return null;
        if (range === 'full')
            return full;
        const inRange = (p: {
            label: string;
        }) => {
            const w = Number(/^W(\d+)/.exec(p.label)?.[1]);
            return w >= startWeek && w <= endWeek;
        };
        const session_volume = full.session_volume.filter(inRange);
        return { ...full, session_volume, completed: session_volume.length,
            scheduled: full.scheduled / full.program_weeks * (endWeek - startWeek + 1),
            strength: full.strength.filter(inRange), volume: full.volume.filter(inRange),
            recovery: full.recovery.filter(inRange),
            exercises: full.exercises.map(e => ({ ...e, points: e.points.filter(inRange) })).filter(e => e.points.length) };
    }, [full, range, startWeek, endWeek]);
    // --- Strength overview calculations ---
    // Use the highest estimate in the selected period for peak progress.
    const best = data?.strength.length ? Math.max(...data.strength.map(p => p.value)) : undefined;
    // Exclude taper sessions from the recent strength average.
    const recent = data?.strength.filter(p => Number(/^W(\d+)/.exec(p.label)?.[1]) < 12).slice(-3) ?? [];
    const trend = recent.length ? recent.reduce((sum, p) => sum + p.value, 0) / recent.length : undefined;
    const gain = data && best !== undefined ? best - data.start : undefined;
    const goalProgress = data && gain !== undefined && data.goal > data.start ? Math.max(0, Math.min(100, gain / (data.goal - data.start) * 100)) : 0;
    const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}`;
    // --- Exercise selection ---
    // Fall back to the first available exercise if the selected one has no data.
    const exercise = data?.exercises.find(e => e.id === selected) ?? data?.exercises[0];
    // --- Dashboard layout ---
    return <SafeAreaView style={s.screen}>
        <ScrollView contentContainerStyle={s.content} stickyHeaderIndices={[2]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => setRefresh(n => n + 1)} tintColor="#80aaff"/>}>
    <TouchableOpacity onPress={() => programId ? router.replace({ pathname: "/program/[id]", params: { id: String(programId) } }) : router.replace("/programs")}>
                <Text style={s.link}>‹ Back</Text>
            </TouchableOpacity>
    <Text style={s.title}>Your Progress</Text>
    {/* Sticky time frame controls */}
    <View style={s.sticky}>
                <View style={s.row}>
      {(['week', 'month', 'full'] as const).map(option => (<TouchableOpacity key={option} style={[s.rangeButton, range === option && s.activeRange]} onPress={() => { setRange(option); setPeriod(0); }} accessibilityRole="button" accessibilityState={{ selected: range === option }}>
          <Text style={s.rangeText}>
            {option === 'week' ? 'Week' : option === 'month' ? 'Month' : 'Full Program'}
          </Text>
        </TouchableOpacity>))}
    </View>
    {range !== 'full' && (<View style={s.row}>
        <TouchableOpacity disabled={safePeriod === 0} onPress={() => setPeriod(safePeriod - 1)}>
          <Text style={[s.link, safePeriod === 0 && s.disabled]}>‹ Previous</Text>
        </TouchableOpacity>
        <Text style={s.value}>
                        {range === 'week' ? `Week ${startWeek}` : `Weeks ${startWeek}–${endWeek}`}
                    </Text>
        <TouchableOpacity disabled={safePeriod >= periodCount - 1} onPress={() => setPeriod(safePeriod + 1)}>
          <Text style={[s.link, safePeriod >= periodCount - 1 && s.disabled]}>Next ›</Text>
        </TouchableOpacity>
      </View>)}
    </View>
    {/* Loading, error, and dashboard content */}
        {!data && (loading || refreshing) ? <ActivityIndicator color="#80aaff"/> : error && !data ? <View style={s.card}>
                <Text style={s.value}>{error}</Text>
                <TouchableOpacity onPress={() => setRefresh(n => n + 1)}>
                    <Text style={s.link}>Retry</Text>
                </TouchableOpacity>
            </View> : data && <>
      {error ? <Text style={s.muted}>Refresh failed: {error}. Pull down to retry.</Text> : null}
      <Text style={s.muted}>{data.lift} · Completed workouts only</Text>
      {/* Strength overview and goal progress */}
        <View style={s.card}>
                    <Text style={s.heading}>Strength overview</Text>
        <View style={s.row}>
                        <View style={{ flex: 1 }}>
                            <Text style={s.muted}>Starting PR</Text>
                            <Text style={s.metric}>{data.start} lb</Text>
                        </View>
                        <View style={{ flex: 1.25 }}>
                            <Text style={s.muted}>Estimated 1RM</Text>
                            <Text style={s.metric}>
                                {best === undefined ? '—' : `${best} lb`}
                            </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.muted}>Goal PR</Text>
                            <Text style={s.metric}>{data.goal} lb</Text>
                        </View>
                    </View>
        <View style={s.row}>
                        <View style={{ flex: 1 }}>
                            <Text style={s.muted}>Peak estimated gain</Text>
                            <Text style={[s.metric, { color: gain !== undefined && gain > 0 ? '#65cf99' : '#fff' }]}>
                                {gain === undefined ? '—' : `${signed(gain)} lb`}
                            </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={s.muted}>Change from starting PR</Text>
                            <Text style={s.metric}>
                                {gain === undefined || !data.start ? '—' : `${signed(gain / data.start * 100)}%`}
                            </Text>
                        </View>
                    </View>
        <Text style={s.muted}>Recent strength average (up to 3 non-taper sessions)</Text>
                    <Text style={s.metric}>
                        {trend === undefined ? '—' : `${trend.toFixed(1)} lb`}
                    </Text>
        <Text style={s.muted}>Goal progress · {best === undefined ? 'No estimate yet' : `${goalProgress.toFixed(0)}% of planned gain (peak)`}</Text>
        <View style={s.track}>
                        <View style={{ height: 8, width: `${goalProgress}%`, backgroundColor: '#65cf99', borderRadius: 4 }}/>
                    </View>
        <Text style={s.value}>{data.completed} / {data.scheduled} workouts completed</Text>
                    <Text style={s.muted}>{data.scheduled ? `${(data.completed / data.scheduled * 100).toFixed(1)}% completion` : 'No scheduled workouts'} · Selected period</Text>
      </View>
      {/* Estimated strength chart */}
        <View style={s.card}>
                    <Text style={s.heading}>Estimated 1RM</Text>
                    <Plot key={`strength-${query}`} points={data.strength} unit="lb" goal={data.goal}/>
                    <Text style={s.muted}>Best eligible primary working set per session. Epley estimate using reps + RIR (up to 12 effective reps); excludes failures and 10+ RIR.</Text>
                </View>
      {/* Exercise selector and progression chart */}
        <View style={s.card}>
                    <Text style={s.heading}>Exercise progression</Text>
                    <TouchableOpacity style={s.dropdown} onPress={() => setMenu(true)} disabled={!data.exercises.length}>
                        <Text style={s.value}>
                            {exercise?.name ?? 'No exercises'}
                        </Text>
                        <Text style={s.value}>⌄</Text>
                    </TouchableOpacity>
                    <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
                        <View style={s.modal}>
                            <View style={s.card}>
                                <Text style={s.heading}>Select exercise</Text>
                                <ScrollView style={{ maxHeight: 350 }}>
                                    {data.exercises.map(e => <TouchableOpacity key={e.id} style={s.dropdown} onPress={() => { setSelected(e.id); setMenu(false); }}>
                                        <Text style={s.value}>
                                            {e.name}
                                            {e.id === exercise?.id ? ' ✓' : ''}
                                        </Text>
                                    </TouchableOpacity>)}
                                </ScrollView>
                                <TouchableOpacity onPress={() => setMenu(false)}>
                                    <Text style={s.link}>Cancel</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </Modal>
                    <Plot key={`exercise-${query}-${exercise?.id}`} points={exercise?.points ?? []} unit="lb"/>
                    <Text style={s.muted}>Heaviest logged working weight per session, including failed attempts with completed reps.</Text>
                </View>
      {/* Training volume chart */}
        <View style={s.card}>
                    <Text style={s.heading}>
                        {range === 'week' ? 'Workout training volume' : 'Weekly training volume'}
                    </Text>
                    <Plot key={`volume-${query}`} points={range === 'week' ? data.session_volume : data.volume} unit="lb" bars/>
                    <Text style={s.muted}>Working weight × actual reps, excluding warm-ups.</Text>
                </View>
      {/* Recovery chart and optional strength overlay */}
        <View style={[s.card, { paddingHorizontal: 10 }]}>
                    <Text style={s.heading}>Recovery &amp; performance</Text>
                    <TouchableOpacity style={s.dropdown} onPress={() => setOverlay(v => !v)}>
                        <Text style={s.value}>{overlay ? "✓" : "○"} Show strength performance</Text>
                    </TouchableOpacity>
                    <Plot key="recovery" points={[]} unit="hrs" series={[
                { name: 'Sleep', color: '#80aaff', unit: 'hrs', points: data.recovery.map(p => ({ label: p.label, value: p.sleep })) },
                { name: 'Fatigue', color: '#f5a65b', unit: '/5', rightAxis: true, points: data.recovery.map(p => ({ label: p.label, value: p.fatigue })) },
                { name: 'Soreness', color: '#d49aff', unit: '/5', rightAxis: true, points: data.recovery.map(p => ({ label: p.label, value: p.soreness })) },
                ...(overlay ? [{ name: 'Est. 1RM', color: '#65cf99', unit: 'lb', strengthAxis: true, points: data.strength.filter(p => data.recovery.some(r => r.label === p.label)) }] : []),
            ]}/>
                    <Text style={s.muted}>Left axis: sleep (hours). Right axis: fatigue and soreness (0–5 scale). {overlay ? "Green line: estimated 1RM on a separate normalized scale; tap a session for pounds. Tap any colored metric button to hide or show its line. Associations do not prove causation." : "Tap any colored metric button to hide or show its line."}</Text>
                </View>
    </>}
  </ScrollView>
    </SafeAreaView>;
}
// -----------------------------------------------------------------------------
// Styles
// -----------------------------------------------------------------------------
const s = StyleSheet.create({ sticky: { backgroundColor: '#121212', paddingVertical: 8, gap: 10 }, metric: { fontSize: 25, fontWeight: '600', color: '#fff' }, dropdown: { backgroundColor: '#333', padding: 12, borderRadius: 10, flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }, modal: { flex: 1, backgroundColor: '#000a', justifyContent: 'center', padding: 24 }, rangeButton: { flex: 1, paddingVertical: 12, backgroundColor: '#333', borderRadius: 10, alignItems: 'center' }, activeRange: { backgroundColor: '#34558a' }, rangeText: { color: '#fff', fontSize: 14, fontWeight: '600' }, disabled: { opacity: 0.35 }, screen: { flex: 1, backgroundColor: '#121212' }, content: { padding: 20, paddingBottom: 110, gap: 16 }, title: { fontSize: 30, fontWeight: 'bold', color: '#fff' }, heading: { fontSize: 20, fontWeight: 'bold', color: '#fff' }, value: { fontSize: 16, color: '#fff', fontWeight: '600' }, muted: { color: '#aaa', fontSize: 13 }, link: { color: '#80aaff', fontSize: 17, paddingVertical: 8 }, card: { backgroundColor: '#222', borderRadius: 16, padding: 18, gap: 12 }, row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 }, track: { height: 8, backgroundColor: '#444', borderRadius: 4 }, chip: { backgroundColor: '#333', borderRadius: 10, padding: 10, marginRight: 8 } });
