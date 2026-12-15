{{/* Common labels. */}}
{{- define "buggybooks.labels" -}}
app.kubernetes.io/name: buggybooks
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
{{- end }}

{{/* Selector labels for one component (backend or frontend). */}}
{{- define "buggybooks.selector" -}}
app.kubernetes.io/name: buggybooks
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/component: {{ .component }}
{{- end }}

{{/* Name of the Secret that holds JWT_SECRET. */}}
{{- define "buggybooks.jwtSecretName" -}}
{{- if .Values.jwt.existingSecret -}}
{{ .Values.jwt.existingSecret }}
{{- else -}}
{{ printf "%s-jwt" .Release.Name }}
{{- end -}}
{{- end }}
