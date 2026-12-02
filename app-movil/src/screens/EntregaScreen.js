import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Encabezado from '../components/Encabezado';
import MapaPuntos from '../components/MapaPuntos';
import Boton from '../components/Boton';
import SelectorMunicipalidad from '../components/SelectorMunicipalidad';
import useLocation from '../hooks/useLocation';
import usePuntos from '../hooks/usePuntos';
import { useAuth } from '../context/AuthContext';
import * as entregaService from '../services/entregaService';
import { COLORS, ESPACIOS, RADIOS, TIPOGRAFIA } from '../theme';
import { USAR_DATOS_PRUEBA, completarSimulacion } from '../utils/datosPrueba';
import { distanciaKm } from '../utils/fecha';
import { normalizarCoordenadas, tieneCoordenadas } from '../utils/geo';

const PREFIJO_MUNICIPALIDAD = /^Municipalidad\s+(Provincial|Distrital)\s+de\s+/i;

function municipalidadDe(punto) {
  if (!punto) return '';
  return String(punto.municipalidadNombre || punto.nombre || '')
    .replace(PREFIJO_MUNICIPALIDAD, '')
    .trim();
}

export default function EntregaScreen({ route, navigation }) {
  const { entrega, punto, fotoUri, ubicacion: ubicacionRuta } = route.params || {};
  const { usuario } = useAuth();
  const { ubicacion } = useLocation();
  const ubicacionActual = useMemo(
    () => normalizarCoordenadas(ubicacionRuta) || normalizarCoordenadas(ubicacion),
    [ubicacionRuta, ubicacion]
  );
  const { puntos, cargando } = usePuntos(ubicacionActual);
  const [seleccionado, setSeleccionado] = useState(punto?.id ?? entrega?.puntoRecoleccionId ?? null);
  const [municipalidad, setMunicipalidad] = useState('Todas');
  const [mostrarMas, setMostrarMas] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [error, setError] = useState('');

  const municipalidades = useMemo(() => {
    const vistas = new Set();
    puntos.forEach((p) => {
      const nombre = municipalidadDe(p);
      if (nombre) vistas.add(nombre);
    });
    return ['Todas', ...Array.from(vistas).sort((a, b) => a.localeCompare(b, 'es'))];
  }, [puntos]);

  const visibles = useMemo(
    () => (municipalidad === 'Todas' ? puntos : puntos.filter((p) => municipalidadDe(p) === municipalidad)),
    [puntos, municipalidad]
  );

  const activo = visibles.find((p) => String(p.id) === String(seleccionado)) || visibles[0] || null;
  const masCercanoId = ubicacionActual && puntos.length ? puntos[0].id : null;
  const listaPuntos = useMemo(() => {
    if (mostrarMas) return visibles;
    const base = visibles.slice(0, 3);
    if (activo && !base.some((p) => String(p.id) === String(activo.id))) base.push(activo);
    return base;
  }, [visibles, mostrarMas, activo]);

  async function continuar() {
    if (!activo) return setError('Selecciona un punto de acopio para continuar');
    if (!fotoUri) return setError('No se encontró la foto. Vuelve a tomarla.');
    if (!usuario?.id) return setError('Tu sesión ha expirado. Inicia sesión nuevamente.');
    if (!tieneCoordenadas(ubicacionActual) && !USAR_DATOS_PRUEBA) return setError('Activa el GPS para registrar la entrega');

    try {
      setError('');
      setRegistrando(true);
      if (USAR_DATOS_PRUEBA) {
        navigation.replace('Confirmacion', {
          entrega: completarSimulacion({
            ...entrega,
            puntoRecoleccionId: activo.id,
            puntoRecoleccionNombre: activo.nombre,
            puntoRecoleccionDireccion: activo.direccion,
          }),
        });
        return;
      }

      const coordenadas = normalizarCoordenadas(ubicacionActual);
      const registrada = await entregaService.registrarEntrega({
        puntoRecoleccionId: activo.id,
        fotoUri,
        latitud: coordenadas?.latitud,
        longitud: coordenadas?.longitud,
      });

      let final = registrada;
      if (entrega?.clasificacionCorregida && entrega?.tipoRaee && registrada?.id) {
        try {
          final = await entregaService.corregirClasificacion(registrada.id, entrega.tipoRaee);
        } catch (_e) {
          final = {
            ...registrada,
            tipoRaee: entrega.tipoRaee,
            nombreCategoriaVisible: entrega.nombreCategoriaVisible || registrada.nombreCategoriaVisible,
            clasificacionCorregida: true,
          };
        }
      }
      navigation.replace('Confirmacion', { entrega: final });
    } catch (err) {
      setError(err.normalizado || 'No se pudo registrar la entrega. Intenta nuevamente.');
    } finally {
      setRegistrando(false);
    }
  }

  return (
    <View style={styles.fondo}>
      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        <Encabezado titulo="Registrar entrega" onBack={() => navigation.goBack()} />

        <View style={styles.mapa}>
          <MapaPuntos puntos={visibles} ubicacion={ubicacionActual} seleccionado={activo} onSelect={(p) => setSeleccionado(p.id)} alto={170} radio={RADIOS.lg} />
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardLabel}>Punto seleccionado</Text>
            {masCercanoId != null && activo && String(activo.id) === String(masCercanoId) ? (
              <View style={styles.tag}><Text style={styles.tagTexto}>Más cercano</Text></View>
            ) : null}
          </View>
          {activo ? (
            <>
              <Text style={styles.cardNombre}>{activo.nombre}</Text>
              <Text style={styles.cardDireccion}>{activo.direccion || 'Sin dirección registrada'}</Text>
              <View style={styles.metaRow}>
                {activo.distanciaM != null ? <Text style={styles.meta}>A {distanciaKm(activo.distanciaM)}</Text> : null}
                {activo.horarioAtencion ? <Text style={styles.meta} numberOfLines={1}>{activo.horarioAtencion}</Text> : null}
              </View>
            </>
          ) : (
            <Text style={styles.detalle}>{cargando ? 'Buscando puntos cercanos...' : 'No hay puntos disponibles.'}</Text>
          )}
        </View>

        {!ubicacionActual ? (
          <View style={styles.aviso}>
            <Ionicons name="navigate-circle-outline" size={14} color={COLORS.info} />
            <Text style={styles.avisoTexto}>Activa tu ubicación para ordenar los puntos por cercanía.</Text>
          </View>
        ) : null}

        <View style={styles.seccionRow}>
          <Text style={styles.label}>Otros puntos{visibles.length ? ` (${visibles.length})` : ''}</Text>
          {visibles.length > 3 ? (
            <TouchableOpacity onPress={() => setMostrarMas((v) => !v)}>
              <Text style={styles.verMas}>{mostrarMas ? 'Ver menos' : 'Ver más'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {listaPuntos.map((p) => {
          const esActivo = activo && String(p.id) === String(activo.id);
          return (
            <TouchableOpacity key={p.id} style={[styles.lugar, esActivo && styles.lugarActivo]} activeOpacity={0.85} onPress={() => setSeleccionado(p.id)}>
              <View style={[styles.radio, esActivo && styles.radioActivo]} />
              <View style={styles.lugarTextos}>
                <Text style={styles.lugarNombre} numberOfLines={1}>{p.nombre}</Text>
                <Text style={styles.detalle} numberOfLines={1}>
                  {p.distanciaM != null ? `A ${distanciaKm(p.distanciaM)} · ` : ''}{p.direccion || 'Sin dirección'}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}

        {!visibles.length && !cargando ? <Text style={styles.detalle}>No hay puntos de acopio para esta municipalidad.</Text> : null}

        {municipalidades.length > 1 ? (
          <View style={styles.selectorZona}>
            <Text style={styles.labelSecundario}>Filtrar por municipalidad</Text>
            <SelectorMunicipalidad opciones={municipalidades} valor={municipalidad} onChange={(v) => { setMunicipalidad(v); setMostrarMas(false); }} />
          </View>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Boton titulo="Registrar entrega" onPress={continuar} style={styles.boton} cargando={registrando} deshabilitado={!activo || registrando} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: COLORS.bgTop },
  contenido: { paddingHorizontal: ESPACIOS.page, paddingTop: ESPACIOS.md, paddingBottom: ESPACIOS.xxl },
  mapa: { marginBottom: ESPACIOS.lg },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: '#9BD3B2', borderRadius: RADIOS.lg, padding: 14, marginBottom: 12 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  cardLabel: { ...TIPOGRAFIA.micro, fontSize: 11, color: COLORS.primaryText, fontFamily: 'DMSans_700Bold' },
  cardNombre: { ...TIPOGRAFIA.h4, fontSize: 15, color: COLORS.inkItem, marginBottom: 2 },
  cardDireccion: { ...TIPOGRAFIA.small, fontSize: 12.5, color: COLORS.mutSoft, marginBottom: 6 },
  metaRow: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  meta: { ...TIPOGRAFIA.micro, fontSize: 11.5, color: COLORS.inkItem },
  seccionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, marginBottom: 10 },
  label: { ...TIPOGRAFIA.h4, fontSize: 14 },
  labelSecundario: { ...TIPOGRAFIA.small, fontSize: 13, color: COLORS.inkItem, marginBottom: 8 },
  verMas: { ...TIPOGRAFIA.small, fontSize: 12.5, color: COLORS.primaryText, fontFamily: 'DMSans_700Bold' },
  selectorZona: { marginTop: 14 },
  aviso: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: COLORS.primaryPale, borderWidth: 1, borderColor: COLORS.primaryRing, borderRadius: RADIOS.md, paddingHorizontal: 11, paddingVertical: 8, marginBottom: 10 },
  avisoTexto: { flex: 1, ...TIPOGRAFIA.micro, fontSize: 11, color: COLORS.inkItem },
  detalle: { ...TIPOGRAFIA.micro, fontSize: 12, color: COLORS.mutSoft, marginTop: 2 },
  error: { ...TIPOGRAFIA.micro, fontSize: 11.5, color: COLORS.danger, textAlign: 'center', marginTop: 10 },
  lugar: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: RADIOS.boton, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.surface, marginBottom: 8 },
  lugarActivo: { borderColor: '#9BD3B2', backgroundColor: COLORS.primaryPale },
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: COLORS.lineTab },
  radioActivo: { borderWidth: 5, borderColor: '#0B9253' },
  lugarTextos: { flex: 1 },
  lugarNombre: { ...TIPOGRAFIA.small, fontSize: 13, fontFamily: 'DMSans_600SemiBold', color: COLORS.inkItem },
  tag: { backgroundColor: COLORS.primarySoft, borderRadius: RADIOS.pill, paddingHorizontal: 7, paddingVertical: 2 },
  tagTexto: { ...TIPOGRAFIA.micro, fontSize: 9.5, fontFamily: 'DMSans_700Bold', color: COLORS.primaryText },
  boton: { marginTop: 14 },
});
